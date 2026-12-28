// What is wrong with the pages themselves: broken links, a page's shape, and
// words the writing rules leave out.
import { posix } from "node:path";
import {
  anchors,
  headings,
  linesOf,
  links,
  proseLines,
  withoutCode,
  type Page,
} from "./markdown.js";

const EXTERNAL = /^[a-z][a-z0-9+.-]*:/i;

/** Where a link leads, as a repo-relative path and an anchor. */
function resolveLink(from: string, target: string) {
  const [path = "", anchor] = target.split("#", 2);
  const file =
    path === "" ? from : posix.join(posix.dirname(from), decodeURI(path));
  return { file: file.replace(/\/$/, ""), anchor };
}

/**
 * `files` holds every file and folder of the repo, so that a link with the wrong
 * letter case fails on every system.
 */
export function findBrokenLinks(
  pages: readonly Page[],
  files: ReadonlySet<string>,
): string[] {
  const byPath = new Map(pages.map((page) => [page.path, page]));
  return pages.flatMap((page) =>
    links(page.text).flatMap(({ target, line }) => {
      if (EXTERNAL.test(target)) return [];
      const at = `${page.path}:${String(line)}`;
      const { file, anchor } = resolveLink(page.path, target);
      if (!files.has(file)) {
        return [
          `${at} links to ${target}, which does not exist. Fix the link.`,
        ];
      }
      const linked = byPath.get(file);
      if (
        anchor !== undefined &&
        linked !== undefined &&
        !anchors(linked.text).has(anchor)
      ) {
        return [
          `${at} links to #${anchor}, but ${file} has no such heading. Fix the link.`,
        ];
      }
      return [];
    }),
  );
}

const MAX_DESCRIPTION = 160;

function frontMatterProblem(page: Page): string | undefined {
  const [open, field = "", close] = linesOf(page.text);
  const description = /^description: (\S.*)$/.exec(field)?.[1];
  if (open !== "---" || close !== "---" || description === undefined) {
    return `${page.path} must start with front matter that holds only a description.`;
  }
  return description.length > MAX_DESCRIPTION
    ? `${page.path} has a description of ${String(description.length)} characters. Cut it to ${String(MAX_DESCRIPTION)} or fewer.`
    : undefined;
}

export function findPageShapeProblems(pages: readonly Page[]): string[] {
  const home = "docs/README.md";
  const problems: string[] = [];
  const onHome = new Set<string>();
  for (const page of pages) {
    const frontMatter = frontMatterProblem(page);
    if (frontMatter !== undefined) problems.push(frontMatter);
    const titles = headings(page.text).filter(({ level }) => level === 1);
    if (titles.length !== 1) {
      problems.push(
        `${page.path} has ${String(titles.length)} \`#\` titles. Give it one.`,
      );
    }
    for (const { target, alt, line } of links(page.text)) {
      if (page.path === home) onHome.add(resolveLink(home, target).file);
      if (alt?.trim() === "") {
        problems.push(
          `${page.path}:${String(line)} has a picture with no alt text. Say what it shows.`,
        );
      }
    }
  }
  for (const { path } of pages) {
    if (path !== home && !onHome.has(path)) {
      problems.push(`${path} is not linked from ${home}. Add a link there.`);
    }
  }
  return problems;
}

export function findUnusedPictures(
  pages: readonly Page[],
  pictures: readonly string[],
): string[] {
  const used = new Set(
    pages.flatMap((page) =>
      links(page.text).map(({ target }) => resolveLink(page.path, target).file),
    ),
  );
  return pictures
    .filter((picture) => !used.has(picture))
    .map((picture) => `No page shows ${picture}. Use it or delete it.`);
}

// Kept short: a word belongs here only when no sentence of ours can need it.
const WORDS: readonly (readonly [RegExp, string])[] = [
  [/\u2014/, "an em dash"],
  [/\bcolor(s|ed|ing)?\b/i, "the US spelling of colour"],
  [/\bbehavior/i, "the US spelling of behaviour"],
  [/\borganiz/i, "the US spelling of organise"],
  [/\bcustomiz/i, "the US spelling of customise"],
  // "Right-click" and "double-click" have no other word.
  [/(?<!-)\bclick(s|ed|ing)?\b/i, "click: write select"],
  [/\b(simply|easily|seamless|powerful|utiliz\w*)\b/i, "a word to cut"],
  [/\be\.g\.|\bi\.e\.|\betc\./i, "a Latin short form"],
];

/** Code and bold are left out: both quote what a screen says. */
export function findForbiddenWords(pages: readonly Page[]): string[] {
  return pages.flatMap((page) =>
    proseLines(page.text).flatMap((line, number) => {
      const own = withoutCode(line)
        .replace(/\*\*.+?\*\*/g, " ")
        .replace(/\]\([^)]*\)/g, "]")
        .replace(/https?:\/\/\S+/g, " ");
      return WORDS.filter(([pattern]) => pattern.test(own)).map(
        ([, what]) =>
          `${page.path}:${String(number + 1)} has ${what}. See the writing rules and reword it.`,
      );
    }),
  );
}
