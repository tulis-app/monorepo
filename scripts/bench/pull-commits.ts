// Makes commits that change some docs, as a pull would bring them in.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { GitRunner } from "../corpora/fetch-corpus.ts";
import { listDocFiles, readDoc, type DocFile } from "./doc-pages.ts";

const GIT_TIMEOUT_MS = 60 * 1000;
const AUTHOR = [
  "-c",
  "user.name=Bench",
  "-c",
  "user.email=bench@example.invalid",
];

export interface Pull {
  readonly commit: string;
  /** The changed docs with their new contents' IDs. */
  readonly changed: readonly DocFile[];
}

export interface PullOptions {
  readonly git: GitRunner;
  /** A throwaway copy. Its index is overwritten; no file is checked out. */
  readonly dir: string;
  readonly folder: string;
  readonly pulls: number;
  readonly docsPerPull: number;
}

async function writeBlob(
  git: GitRunner,
  dir: string,
  text: string,
): Promise<string> {
  const file = join(dir, ".git", "bench-blob");
  await writeFile(file, text);
  const output = await git(
    ["hash-object", "-w", "--no-filters", "--", file],
    dir,
    GIT_TIMEOUT_MS,
  );
  return output.trim();
}

async function changeDoc(options: PullOptions, doc: DocFile): Promise<DocFile> {
  const { git, dir } = options;
  const text = await readDoc(git, dir, doc);
  if (text === undefined) {
    throw new Error(`The doc set does not hold the text of ${doc.path}`);
  }
  // The path makes the new contents differ from every other doc's.
  const added = `${text}\n\nThis line was added to ${doc.path}.\n`;
  return { path: doc.path, blobId: await writeBlob(git, dir, added) };
}

/** Puts the changed docs in the index and commits it on `parent`. */
async function commitChanges(
  options: PullOptions,
  parent: string,
  changed: readonly DocFile[],
): Promise<string> {
  const { git, dir } = options;
  const entries = changed.flatMap(({ path, blobId }) => [
    "--cacheinfo",
    `100644,${blobId},${path}`,
  ]);
  await git(["update-index", "--add", ...entries], dir, GIT_TIMEOUT_MS);
  // A saved corpus may lack files outside the docs folder.
  const tree = await git(["write-tree", "--missing-ok"], dir, GIT_TIMEOUT_MS);
  const commit = await git(
    [...AUTHOR, "commit-tree", tree.trim(), "-p", parent, "-m", "Change docs"],
    dir,
    GIT_TIMEOUT_MS,
  );
  return commit.trim();
}

/** A chain of commits on `main`, each changing docs no earlier one changed. */
export async function preparePulls(options: PullOptions): Promise<Pull[]> {
  const { git, dir, folder, pulls, docsPerPull } = options;
  const docs = await listDocFiles(git, dir, folder);
  if (docs.length < pulls * docsPerPull) {
    throw new Error("The doc set has too few docs for these pulls");
  }
  const head = await git(["rev-parse", "refs/heads/main"], dir, GIT_TIMEOUT_MS);
  let parent = head.trim();
  await git(["read-tree", parent], dir, GIT_TIMEOUT_MS);
  const prepared: Pull[] = [];
  for (let pull = 0; pull < pulls; pull++) {
    const changed: DocFile[] = [];
    const first = pull * docsPerPull;
    for (const doc of docs.slice(first, first + docsPerPull)) {
      changed.push(await changeDoc(options, doc));
    }
    parent = await commitChanges(options, parent, changed);
    prepared.push({ commit: parent, changed });
  }
  return prepared;
}
