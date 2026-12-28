/** Turns a docs page, written for GitHub, into the website's two versions. */
import {
  copyAddress,
  DocsError,
  HOME_PAGE,
  pageAddress,
  REPO_FILES,
  resolveLink,
  rewriteLinks,
  SITE,
  type Repo,
} from "./links.ts";
import { mapProse, plainText, splitLines } from "./markdown.ts";

export interface DocsPage {
  title: string;
  description: string;
  /** Everything under the `#` title, with links as written. */
  body: string;
}

export function parsePage(path: string, markdown: string): DocsPage {
  const front = /^---\n([\s\S]*?)\n---\n/.exec(markdown);
  const description = /^description:[ \t]*(.*)$/m.exec(front?.[1] ?? "")?.[1];
  const rest = markdown.slice(front?.[0].length ?? 0).replace(/^\n+/, "");
  const heading = /^# (.*)(?:\n+|$)/.exec(rest);
  if (description === undefined || heading === null) {
    throw new DocsError(
      `${path}: a page starts with a description in front matter, then a "# " title.`,
    );
  }
  return {
    title: plainText(heading[1] ?? ""),
    description: description.trim().replace(/^(["'])(.*)\1$/, "$2"),
    body: rest.slice(heading[0].length),
  };
}

// Stands where a comment was until its line has been dealt with.
const REMOVED = String.fromCodePoint(0);

export function removeIgnoreComments(markdown: string): string {
  const marked = mapProse(markdown, (token) =>
    token.kind === "comment" && /^<!--\s*tulis-ignore/.test(token.value)
      ? REMOVED
      : token.value,
  );
  return marked
    .split("\n")
    .filter(
      (line) =>
        !line.includes(REMOVED) || line.replaceAll(REMOVED, "").trim() !== "",
    )
    .join("\n")
    .replaceAll(REMOVED, "");
}

// The start of a tag. An address such as <https://example.com> isn't one.
const HTML_TAG = /(?<!\\)<(?:\/?[a-z][a-z0-9-]*(?=[\s/>])|[!?])/i;

/** Raw HTML would reach the website as it is, so it stops the build. */
function refuseHtml(path: string, markdown: string): void {
  mapProse(markdown, (token) => {
    const tag = token.kind === "text" ? HTML_TAG.exec(token.value) : null;
    if (tag !== null) {
      throw new DocsError(
        `${path}: raw HTML isn't allowed, and this page has "${tag[0]}". Use Markdown, or put it in code.`,
      );
    }
    return token.value;
  });
}

const NOTE = /^([ \t]*)>[ \t]?\[!(NOTE|TIP|IMPORTANT|WARNING)\][ \t]*$/i;
// Any note marker at the start of a quote, on a list item's own line too.
const ANY_NOTE = /^(?:[ \t>]|[-*+][ \t]|\d{1,9}[.)][ \t])*>[ \t]*(\[![\w-]+\])/;
const ASIDES: Readonly<Record<string, string>> = {
  NOTE: "note[Note]",
  TIP: "tip[Tip]",
  IMPORTANT: "caution[Important]",
  WARNING: "danger[Warning]",
};

/** GitHub's notes as Starlight's asides. Any other note stops the build. */
export function makeAsides(path: string, markdown: string): string {
  const out: string[] = [];
  let open: string | undefined;
  for (const line of splitLines(markdown)) {
    const note = line.code ? null : NOTE.exec(line.text);
    const marker = line.code ? undefined : ANY_NOTE.exec(line.text)?.[1];
    if (note === null && marker !== undefined) {
      throw new DocsError(
        `${path}: the website can't show the note "${marker}" as written. Use > [!NOTE], > [!TIP], > [!IMPORTANT] or > [!WARNING], alone on its own line, not on the line of a list item.`,
      );
    }
    if (open !== undefined) {
      if (line.text.startsWith(`${open}>`)) {
        out.push(open + line.text.slice(open.length + 1).replace(/^ /, ""));
        continue;
      }
      out.push(`${open}:::`);
      open = undefined;
    }
    if (note === null) {
      out.push(line.text);
    } else {
      open = note[1] ?? "";
      out.push(`${open}:::${ASIDES[(note[2] ?? "").toUpperCase()] ?? ""}`);
    }
  }
  if (open !== undefined) out.push(`${open}:::`);
  return out.join("\n");
}

/** The page Starlight builds. The pictures keep their relative addresses. */
export function makeStarlightPage(
  path: string,
  page: DocsPage,
  repo: Repo,
): string {
  refuseHtml(path, page.body);
  const body = rewriteLinks(page.body, (link) => {
    const target = resolveLink(path, link, repo);
    switch (target.kind) {
      case "page":
        return link.startsWith("#")
          ? link
          : pageAddress(target.path) + target.anchor;
      case "file":
        return `${REPO_FILES}/${encodeURI(target.path)}${target.anchor}`;
      default:
        return link;
    }
  });
  // The home page shares the site's name, which would show twice in the tab.
  const head = [{ tag: "title", content: page.title }];
  return [
    "---",
    `title: ${JSON.stringify(page.title)}`,
    ...(path === HOME_PAGE ? [`head: ${JSON.stringify(head)}`] : []),
    `description: ${JSON.stringify(page.description)}`,
    "---",
    "",
    makeAsides(path, removeIgnoreComments(body)),
  ].join("\n");
}

/** The page as Markdown with full web addresses, for AI tools. No `#` title. */
export function makeCopyBody(path: string, page: DocsPage, repo: Repo): string {
  const body = rewriteLinks(page.body, (link) => {
    const target = resolveLink(path, link, repo);
    switch (target.kind) {
      case "page":
        return copyAddress(target.path) + target.anchor;
      case "picture":
        return `${SITE}/academy/${encodeURI(target.path.replace(/^docs\//, ""))}`;
      case "file":
        return `${REPO_FILES}/${encodeURI(target.path)}${target.anchor}`;
      case "external":
        return link;
    }
  });
  return `${removeIgnoreComments(body).trim()}\n`;
}
