// Picks pages of a doc set, and edits them the way a writer might.
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import type { GitRunner } from "../corpora/fetch-corpus.ts";

const GIT_TIMEOUT_MS = 60 * 1000;
/** Candidates are taken every few files, so the pages come from all over. */
const SPREAD = 7;
const FIRST_EDITED_LINE = 10;
const EDITED_LINE_STEP = 15;
const ADDED_SENTENCE = " Please login to the web site.";

export interface DocFile {
  readonly path: string;
  readonly blobId: string;
}

export interface Page {
  readonly path: string;
  readonly text: string;
}

export interface PageSize {
  readonly minLines: number;
  readonly maxLines: number;
}

/** The Markdown files under `folder` on `main`, in path order. Links are left out. */
export async function listDocFiles(
  git: GitRunner,
  dir: string,
  folder: string,
): Promise<DocFile[]> {
  const output = await git(
    ["ls-tree", "-r", "-z", "refs/heads/main", "--", folder],
    dir,
    GIT_TIMEOUT_MS,
  );
  return output.split("\0").flatMap((record) => {
    const tab = record.indexOf("\t");
    const [mode, , blobId] = record.slice(0, tab).split(" ");
    const path = record.slice(tab + 1);
    return mode === "100644" && blobId !== undefined && path.endsWith(".md")
      ? [{ path, blobId }]
      : [];
  });
}

/** Undefined when the saved corpus does not hold the file's contents. */
export async function readDoc(
  git: GitRunner,
  dir: string,
  doc: DocFile,
): Promise<string | undefined> {
  try {
    return await git(["cat-file", "blob", doc.blobId], dir, GIT_TIMEOUT_MS);
  } catch {
    return undefined;
  }
}

function countLines(text: string): number {
  const parts = text.split("\n").length;
  return text.endsWith("\n") ? parts - 1 : parts;
}

/** Adds the same sentence to every 15th line from the 11th that starts with a capital. */
export function editPage(text: string): string {
  const lines = text.split("\n");
  for (let n = FIRST_EDITED_LINE; n < lines.length; n += EDITED_LINE_STEP) {
    const line = lines[n] ?? "";
    if (/^[A-Z]/.test(line)) {
      lines[n] = `${line}${ADDED_SENTENCE}`;
    }
  }
  return lines.join("\n");
}

/**
 * `count` different pages of the wanted size, edited, one at a time, so that a
 * caller need not hold them all. Throws at the end when there are too few.
 */
export async function* findPages(
  git: GitRunner,
  dir: string,
  folder: string,
  count: number,
  size: PageSize,
): AsyncGenerator<Page> {
  const docs = await listDocFiles(git, dir, folder);
  let found = 0;
  for (let offset = 0; offset < SPREAD; offset++) {
    for (let i = offset; i < docs.length && found < count; i += SPREAD) {
      const doc = docs[i];
      const text = doc === undefined ? undefined : await readDoc(git, dir, doc);
      if (doc === undefined || text === undefined) {
        continue;
      }
      const lines = countLines(text);
      if (lines >= size.minLines && lines <= size.maxLines) {
        found += 1;
        yield { path: doc.path, text: editPage(text) };
      }
    }
  }
  if (found < count) {
    throw new Error(
      `Only ${String(found)} pages of the wanted size, ${String(count)} needed`,
    );
  }
}

/** All of `findPages` at once. */
export async function pickPages(
  ...args: Parameters<typeof findPages>
): Promise<Page[]> {
  const pages: Page[] = [];
  for await (const page of findPages(...args)) {
    pages.push(page);
  }
  return pages;
}

/** The full path of `path` inside `root`. Throws for a path that leaves it. */
export function pathInside(root: string, path: string): string {
  const full = resolve(root, path);
  if (!full.startsWith(`${resolve(root)}${sep}`)) {
    throw new Error("A path in the doc set leaves the repo folder");
  }
  return full;
}

export async function writePage(root: string, page: Page): Promise<string> {
  const file = pathInside(root, page.path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, page.text);
  return file;
}
