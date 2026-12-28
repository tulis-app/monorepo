/** Writes the generated files into site/, clearing the old ones first. */
import {
  copyFileSync,
  lstatSync,
  mkdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import {
  LLMS_FILE,
  LLMS_FULL_FILE,
  makeSiteFiles,
  PAGES_FOLDER,
  PUBLIC_FOLDER,
  SIDEBAR_FOLDER,
  type SiteFiles,
} from "./make-site-files.ts";
import { readRepo } from "./read-pages.ts";

/** The only things ever deleted. */
const GENERATED = [
  PAGES_FOLDER,
  PUBLIC_FOLDER,
  SIDEBAR_FOLDER,
  LLMS_FILE,
  LLMS_FULL_FILE,
];

/**
 * The full path of `path` in the repo. Refuses one that goes through a link,
 * which could lead a write or a delete somewhere else.
 */
function ownPath(repoRoot: string, path: string): string {
  let full = repoRoot;
  for (const part of path.split("/")) {
    full = join(full, part);
    const found = lstatSync(full, { throwIfNoEntry: false });
    if (found?.isSymbolicLink() === true) {
      throw new Error(`${path} goes through a link. Remove the link.`);
    }
  }
  return full;
}

export function writeSite(repoRoot: string): SiteFiles {
  const site = makeSiteFiles(readRepo(repoRoot));
  for (const path of GENERATED) {
    rmSync(ownPath(repoRoot, path), { recursive: true, force: true });
  }
  for (const [path, content] of site.files) {
    const full = ownPath(repoRoot, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  for (const { from, to } of site.copies) {
    const full = ownPath(repoRoot, to);
    mkdirSync(dirname(full), { recursive: true });
    copyFileSync(ownPath(repoRoot, from), full);
  }
  return site;
}
