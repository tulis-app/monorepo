/**
 * The little of Markdown the website needs: which lines are code, and inside
 * the other lines, which parts are code spans or HTML comments.
 */

export interface Line {
  text: string;
  /** Part of a fenced or indented code block, fences included. */
  code: boolean;
}

export interface Token {
  kind: "text" | "code" | "comment";
  value: string;
}

const FENCE =
  /^[ \t]*(?:>[ \t]*)*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)?(`{3,}|~{3,})(.*)$/;
const CLOSING_FENCE = /^[ \t]*(`{3,}|~{3,})[ \t]*$/;
const CLOSING_QUOTED_FENCE = /^[ \t]*(?:>[ \t]*)+(`{3,}|~{3,})[ \t]*$/;
const LIST_MARKER = /^( *)((?:[-*+]|\d{1,9}[.)]) +)/;
const QUOTED = /^[ \t]*>/;
/** A line that starts a new block, so no code span can cross into it. */
const BLOCK_START = /^[ \t]*(?:#{1,6} |\||[-*+] |\d{1,9}[.)] )/;

export function splitLines(markdown: string): Line[] {
  const lines: Line[] = [];
  let fence: { marks: string; quoted: boolean } | undefined;
  const lists: number[] = [];
  let afterBlank = true;
  let indented = false;

  for (const text of markdown.split("\n")) {
    if (fence !== undefined && !(fence.quoted && !QUOTED.test(text))) {
      const pattern = fence.quoted ? CLOSING_QUOTED_FENCE : CLOSING_FENCE;
      const closing = pattern.exec(text)?.[1];
      if (closing?.startsWith(fence.marks) === true) fence = undefined;
      lines.push({ text, code: true });
      continue;
    }
    fence = undefined;

    const blank = text.trim() === "";
    const indent = text.length - text.trimStart().length;
    if (!blank) {
      while (indent < (lists.at(-1) ?? 0)) lists.pop();
      indented = indent >= (lists.at(-1) ?? 0) + 4 && (afterBlank || indented);
    }
    afterBlank = blank;

    const opening = FENCE.exec(text);
    const marks = opening?.[1];
    const info = opening?.[2] ?? "";
    if (
      !indented &&
      marks !== undefined &&
      !(marks.startsWith("`") && info.includes("`"))
    ) {
      fence = { marks, quoted: QUOTED.test(text) };
      lines.push({ text, code: true });
    } else {
      lines.push({ text, code: indented && !blank });
    }

    const marker = LIST_MARKER.exec(text);
    if (marker !== null && !indented) lists.push(marker[0].length);
  }
  return lines;
}

/** Splits one block of prose into text, code spans and HTML comments. */
export function tokenise(block: string): Token[] {
  // Where each run of backticks starts, by its length, in order.
  const runs = new Map<number, number[]>();
  for (const match of block.matchAll(/`+/g)) {
    const starts = runs.get(match[0].length) ?? [];
    starts.push(match.index);
    runs.set(match[0].length, starts);
  }
  const used = new Map<number, number>();
  const closingRun = (length: number, after: number): number | undefined => {
    const starts = runs.get(length) ?? [];
    let next = used.get(length) ?? 0;
    while (next < starts.length && (starts[next] ?? 0) < after) next += 1;
    used.set(length, next);
    return starts[next];
  };

  const tokens: Token[] = [];
  let textStart = 0;
  let commentsClose = true;
  const take = (kind: Token["kind"], start: number, end: number): void => {
    if (start > textStart) {
      tokens.push({ kind: "text", value: block.slice(textStart, start) });
    }
    tokens.push({ kind, value: block.slice(start, end) });
    textStart = end;
  };

  // An escaped character is matched first, so an escaped backtick opens nothing.
  const opener = /\\[\s\S]|`+|<!--/g;
  for (let match = opener.exec(block); match; match = opener.exec(block)) {
    const found = match[0];
    if (found === "<!--") {
      const close = commentsClose ? block.indexOf("-->", opener.lastIndex) : -1;
      if (close === -1) {
        commentsClose = false;
        continue;
      }
      take("comment", match.index, close + 3);
      opener.lastIndex = close + 3;
    } else if (found.startsWith("`")) {
      const close = closingRun(found.length, opener.lastIndex);
      if (close === undefined) continue;
      take("code", match.index, close + found.length);
      opener.lastIndex = close + found.length;
    }
  }
  if (textStart < block.length) {
    tokens.push({ kind: "text", value: block.slice(textStart) });
  }
  return tokens;
}

/** Changes text and comments. Code blocks and code spans stay as they are. */
export function mapProse(
  markdown: string,
  change: (token: Token) => string,
): string {
  const out: string[] = [];
  let block: string[] = [];
  const flush = (): void => {
    if (block.length === 0) return;
    const tokens = tokenise(block.join("\n"));
    out.push(
      tokens
        .map((token) => (token.kind === "code" ? token.value : change(token)))
        .join(""),
    );
    block = [];
  };
  for (const line of splitLines(markdown)) {
    if (line.code || line.text.trim() === "") {
      flush();
      out.push(line.text);
    } else {
      if (BLOCK_START.test(line.text)) flush();
      block.push(line.text);
    }
  }
  flush();
  return out.join("\n");
}

/** A heading as a reader sees it: no link addresses, backticks, bold marks or escapes. */
export function plainText(heading: string): string {
  return tokenise(heading.trim())
    .map((token) => {
      if (token.kind === "comment") return "";
      if (token.kind === "code") return token.value.replace(/^`+|`+$/g, "");
      return token.value.replace(
        /\\([!-/:-@[-`{-~])|!?\[|\]\([^()\s]*\)|\]|[*~]/g,
        "$1",
      );
    })
    .join("")
    .trim();
}

/** The anchors GitHub gives the headings of a page, the `#` title left out. */
export function headingAnchors(markdown: string): Set<string> {
  const anchors = new Set<string>();
  // The last number used for each slug, so repeats don't count from 1 again.
  const numbers = new Map<string, number>();
  for (const line of splitLines(markdown)) {
    const heading = line.code ? null : /^#{2,6} (.*)$/.exec(line.text);
    if (heading === null) continue;
    const slug = plainText(heading[1] ?? "")
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
      .replaceAll(" ", "-");
    let anchor = slug;
    let n = numbers.get(slug) ?? 0;
    while (anchors.has(anchor)) {
      n += 1;
      anchor = `${slug}-${String(n)}`;
    }
    numbers.set(slug, n);
    anchors.add(anchor);
  }
  return anchors;
}
