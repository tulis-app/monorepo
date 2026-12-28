// The little of Markdown the docs checks need. Every function takes the text of
// a page and copes with LF and CRLF line endings.

export interface Page {
  /** Repo-relative, with forward slashes. */
  readonly path: string;
  readonly text: string;
}

// A block can open on a list item's own line. Backticks later on the line make
// it inline code instead.
const FENCE_OPEN = /^(?:[ \t>]|[-*+][ \t]|\d+[.)][ \t])*(`{3,}(?!.*`)|~{3,})/;
const FENCE_CLOSE = /^[ \t>]*(`{3,}|~{3,})[ \t]*$/;
const CODE_SPAN = /(`+)(.+?)(?<!`)\1(?!`)/g;
const BOLD = /\*\*(.+?)\*\*/g;

export function linesOf(text: string): string[] {
  return text.split(/\r?\n/);
}

/** The lines of a page with the fenced code blocks blanked out. */
export function proseLines(text: string): string[] {
  let open: string | undefined;
  return linesOf(text).map((line) => {
    if (open === undefined) {
      open = FENCE_OPEN.exec(line)?.[1];
      return open === undefined ? line : "";
    }
    if (FENCE_CLOSE.exec(line)?.[1]?.startsWith(open)) open = undefined;
    return "";
  });
}

export function codeSpans(line: string): string[] {
  return [...line.matchAll(CODE_SPAN)].map((match) => (match[2] ?? "").trim());
}

export function boldSpans(line: string): string[] {
  return [...line.matchAll(BOLD)].map((match) => match[1] ?? "");
}

export function withoutCode(line: string): string {
  return line.replace(CODE_SPAN, " ");
}

export interface Heading {
  readonly level: number;
  readonly text: string;
  /** Counts from 0. */
  readonly line: number;
}

export function headings(text: string): Heading[] {
  return proseLines(text).flatMap((line, number) => {
    const found = /^(#{1,6})[ \t]+(.*)$/.exec(line);
    return found === null
      ? []
      : [{ level: found[1]?.length ?? 0, text: found[2] ?? "", line: number }];
  });
}

/** The anchors GitHub gives a page's headings. */
export function anchors(text: string): Set<string> {
  const seen = new Map<string, number>();
  const all = new Set<string>();
  for (const heading of headings(text)) {
    const slug = heading.text
      .replace(/\]\([^)]*\)/g, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N} _-]/gu, "")
      .replaceAll(" ", "-");
    const times = seen.get(slug) ?? 0;
    seen.set(slug, times + 1);
    all.add(times === 0 ? slug : `${slug}-${String(times)}`);
  }
  return all;
}

export interface Link {
  readonly target: string;
  /** The alt text of a picture; undefined for a link. */
  readonly alt: string | undefined;
  /** Counts from 1. */
  readonly line: number;
}

const LINK = /(?:!\[([^\]]*)\]|\])\(\s*<?([^)\s>]+)[^)]*\)/g;
// `[name]: page.md`, and the `src` or `href` of an HTML tag.
const OTHER_LINK =
  /^[ \t]*\[[^\]^][^\]]*\]:[ \t]*<?([^\s>]+)|\b(?:src|href)="([^"]+)"/g;

export function links(text: string): Link[] {
  return proseLines(text).flatMap((line, number) => {
    const prose = withoutCode(line);
    return [
      ...[...prose.matchAll(LINK)].map((match) => ({
        target: match[2] ?? "",
        alt: match[1],
        line: number + 1,
      })),
      ...[...prose.matchAll(OTHER_LINK)].map((match) => ({
        target: match[1] ?? match[2] ?? "",
        alt: undefined,
        line: number + 1,
      })),
    ];
  });
}
