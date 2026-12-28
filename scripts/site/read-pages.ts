/** Reads docs/ and the other files its links point to, inside the repo only. */
import {
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { DocsError, type Repo } from "./links.ts";

const MAX_PAGE_BYTES = 1024 * 1024;
const MAX_PICTURE_BYTES = 5 * 1024 * 1024;
const PICTURE = /\.(?:png|svg|jpe?g|gif|webp)$/i;
const MAX_FILES = 500;
const MAX_DEPTH = 5;

function readText(file: string, path: string): string {
  if (statSync(file).size > MAX_PAGE_BYTES) {
    throw new DocsError(`${path}: the file is over 1 MB.`);
  }
  return readFileSync(file, "utf8")
    .replaceAll("\r\n", "\n")
    .replaceAll(String.fromCodePoint(0), "");
}

/** Files under `folder`, as repo paths. Links are not followed. */
function list(root: string, folder: string, depth = 0): string[] {
  if (depth > MAX_DEPTH) {
    throw new DocsError(`${folder}: the folders go too deep.`);
  }
  return readdirSync(join(root, folder), { withFileTypes: true }).flatMap(
    (entry) => {
      const path = `${folder}/${entry.name}`;
      if (entry.isDirectory()) return list(root, path, depth + 1);
      return entry.isFile() ? [path] : [];
    },
  );
}

export function readRepo(repoRoot: string): Repo {
  const root = realpathSync(repoRoot);
  if (!lstatSync(join(root, "docs")).isDirectory()) {
    throw new DocsError("docs/ is not a folder.");
  }
  const files = list(root, "docs").sort();
  if (files.length > MAX_FILES) {
    throw new DocsError(`docs/ holds more than ${String(MAX_FILES)} files.`);
  }

  const pages = new Map<string, string>();
  const pictures = new Set<string>();
  for (const path of files) {
    if (path.endsWith(".md")) {
      pages.set(path, readText(join(root, path), path));
    } else if (path.startsWith("docs/images/") && PICTURE.test(path)) {
      if (statSync(join(root, path)).size > MAX_PICTURE_BYTES) {
        throw new DocsError(`${path}: the picture is over 5 MB.`);
      }
      pictures.add(path);
    }
  }

  return {
    pages,
    pictures,
    readFile(path) {
      let file: string;
      try {
        file = realpathSync(join(root, path));
      } catch {
        return undefined;
      }
      // A link in the repo must not lead the build to a file outside it.
      const inside = relative(root, file);
      if (
        inside === ".." ||
        inside.startsWith(`..${sep}`) ||
        isAbsolute(inside)
      ) {
        return undefined;
      }
      if (!path.endsWith(".md") || !statSync(file).isFile()) return "";
      return readText(file, path);
    },
  };
}
