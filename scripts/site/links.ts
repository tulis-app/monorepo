/** Where each link in a docs page points once the page is on the website. */
import { posix } from "node:path";
import { headingAnchors, mapProse } from "./markdown.ts";

export const SITE = "https://tulis-app.com";
export const REPO_FILES = "https://github.com/tulis-app/monorepo/blob/main";
export const HOME_PAGE = "docs/README.md";

/** A problem in the docs that stops the build. The message says what to fix. */
export class DocsError extends Error {}

export interface Repo {
  /** Every page in docs/, by repo path, with LF line endings. */
  pages: ReadonlyMap<string, string>;
  /** Every file in docs/images/, by repo path. */
  pictures: ReadonlySet<string>;
  /**
   * The text of another file in the repo ("" when it isn't Markdown), or
   * undefined when there is no such file.
   */
  readFile: (path: string) => string | undefined;
}

export type Target =
  | { kind: "external" }
  | { kind: "page"; path: string; anchor: string }
  | { kind: "picture"; path: string; anchor: string }
  | { kind: "file"; path: string; anchor: string };

/** `docs/how-to/x.md` is `how-to/x`; the home page is "". */
export function routeOf(page: string): string {
  if (page === HOME_PAGE) return "";
  return page.replace(/^docs\//, "").replace(/\.md$/, "");
}

export function pageAddress(page: string): string {
  const route = routeOf(page);
  return route === "" ? "/academy/" : `/academy/${route}/`;
}

export function copyAddress(page: string): string {
  const route = routeOf(page);
  return `${SITE}/academy/${route === "" ? "index" : route}.md`;
}

// A page's headings are read once, however many links point at them.
const knownAnchors = new Map<string, Set<string>>();

function anchorsOf(markdown: string): Set<string> {
  const known = knownAnchors.get(markdown) ?? headingAnchors(markdown);
  knownAnchors.set(markdown, known);
  return known;
}

export function resolveLink(from: string, link: string, repo: Repo): Target {
  const broken = (why: string): DocsError =>
    new DocsError(`${from}: the link "${link}" ${why}.`);

  if (link === "") throw broken("has no address");
  if (/^(?:https?:|mailto:)/i.test(link)) return { kind: "external" };
  if (/^[a-z][a-z0-9+.-]*:/i.test(link)) {
    throw broken("uses a kind of address the website doesn't allow");
  }

  const hash = link.indexOf("#");
  const anchor = hash === -1 ? "" : link.slice(hash);
  let file: string;
  let fragment: string;
  try {
    file = decodeURIComponent(hash === -1 ? link : link.slice(0, hash));
    fragment = decodeURIComponent(anchor.slice(1));
  } catch {
    throw broken("isn't a valid address");
  }
  if (file.startsWith("/") || file.includes("\\")) {
    throw broken("must be a relative path with forward slashes");
  }

  const path = file === "" ? from : posix.join(posix.dirname(from), file);
  if (path === ".." || path.startsWith("../")) {
    throw broken("points outside the repo");
  }

  const checkAnchor = (markdown: string): void => {
    if (fragment !== "" && !anchorsOf(markdown).has(fragment)) {
      throw broken("points to a heading that doesn't exist");
    }
  };

  const page = repo.pages.get(path);
  if (page !== undefined) {
    checkAnchor(page);
    return { kind: "page", path, anchor };
  }
  if (repo.pictures.has(path)) return { kind: "picture", path, anchor };

  const text = repo.readFile(path);
  if (text === undefined) throw broken("points nowhere");
  if (path.endsWith(".md")) checkAnchor(text);
  return { kind: "file", path, anchor };
}

const INLINE_LINK = /(\]\([ \t]*)(<[^<>\n]*>|[^()\s]*)/g;
const DEFINITION = /^([ \t]{0,3}\[[^\]\n]+\]:[ \t]+)(<[^<>\n]*>|\S+)/gm;

/** Replaces the address of every link that isn't inside code. */
export function rewriteLinks(
  markdown: string,
  rewrite: (link: string) => string,
): string {
  const replace = (_: string, before: string, address: string): string =>
    before + rewrite(address.replace(/^<|>$/g, ""));
  return mapProse(markdown, (token) =>
    token.kind === "text"
      ? token.value.replace(INLINE_LINK, replace).replace(DEFINITION, replace)
      : token.value,
  );
}
