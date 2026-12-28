/** A small docs set held in memory, for the website tests. */
import type { Repo } from "./links.ts";

export function makePage(title: string, body = ""): string {
  return `---\ndescription: About ${title}.\n---\n\n# ${title}\n\n${body}`;
}

export function memoryRepo(
  pages: Record<string, string>,
  files: Record<string, string> = {},
  pictures: string[] = [],
): Repo {
  const others = new Map(Object.entries(files));
  return {
    pages: new Map(Object.entries(pages)),
    pictures: new Set(pictures),
    readFile: (path) => others.get(path),
  };
}
