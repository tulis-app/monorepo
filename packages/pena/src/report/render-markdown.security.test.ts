import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { visit } from "unist-util-visit";
import { describe, expect, it } from "vitest";
import { escapeMarkdownText } from "./markdown-escape.js";
import { renderReportMarkdown } from "./render-markdown.js";
import type {
  HouseStyleReport,
  ReportDimension,
  ReportDocType,
  ReportValue,
  TeamTerm,
} from "./report-model.js";

const ELLIPSIS = String.fromCodePoint(0x2026);
const FFFD = String.fromCodePoint(0xfffd);

const CJK = String.fromCodePoint(0x4e2d);

/** One text for each construct or character class the escaping has to stop. */
const HOSTILE: readonly string[] = [
  "[x](javascript:alert(1))",
  "![i](http://e.x/a.png)",
  "<script>alert(1)</script>",
  "<http://e.x>",
  "https://e.x",
  "www.e.x",
  "see (WWW.e.x/path?q=1).",
  "(a@b.c) or d@e.f.",
  "12. x",
  "- x",
  "+ x",
  "__a__ **b** ~~c~~",
  "a_**b**_c",
  "_a_b",
  "a_b_",
  "a_ b _c",
  `_${CJK}_${CJK}`,
  "a | b",
  "`",
  "&lt;",
  "\\",
  "x\n# H",
  "__proto__",
  "constructor",
  "a".repeat(10_000),
  `a${String.fromCodePoint(0x202e)}b${String.fromCodePoint(0x200f)}c${String.fromCodePoint(0xfeff)}d`,
  `a${String.fromCodePoint(0x1f600)}${"b".repeat(250)}`,
];

/** What a reader should see of a hostile string after the documented changes. */
function expectedVisible(text: string): string {
  const bidi = new Set([0x200e, 0x200f, 0xfeff]);
  let out = "";
  let count = 0;
  for (const char of text) {
    if (count === 200) return out + ELLIPSIS;
    count += 1;
    const code = char.codePointAt(0) ?? 0;
    if (code === 0x0a || code === 0x0d) out += " ";
    else if (
      bidi.has(code) ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069)
    )
      out += FFFD;
    else out += char;
  }
  return out;
}

function encodedPath(path: string): string {
  return path
    .split("/")
    .map((segment) =>
      encodeURIComponent(segment).replace(
        /[()'*!~]/g,
        (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase(),
      ),
    )
    .join("/");
}

function value(name: string, file: string): ReportValue {
  return {
    value: name,
    observations: 3,
    docs: 2,
    share: 0.6,
    evidence: [
      { file, line: 4 },
      { file, line: 4 },
    ],
    spelling: undefined,
  };
}

function dimension(
  name: string,
  winner: string,
  file: string,
): ReportDimension {
  return {
    dimension: name,
    status: "convention",
    winner,
    totalObservations: 5,
    docs: 5,
    values: [value(winner, file), value(`${winner}2`, file)],
    otherValues: 0,
    otherObservations: 0,
  };
}

function hostileReport(h: string): HouseStyleReport {
  const file = `docs/${h}/a b.md`;
  const noClear: ReportDimension = {
    ...dimension(`term.${h}`, h, file),
    status: "no-clear-convention",
    winner: undefined,
  };
  const marker: ReportDimension = {
    ...dimension("admonition.syntax", h, file),
    status: "no-clear-convention",
    winner: undefined,
    values: [{ ...value("directive", file), spelling: h }, value(h, file)],
  };
  const term = (settled: boolean, ...dimensions: string[]): TeamTerm => ({
    groupId: "x",
    term: h,
    places: dimensions.map((name) => ({
      dimension: name,
      termDocs: 1,
      docs: 2,
    })),
    settled,
  });
  const docType: ReportDocType = {
    type: h,
    docs: 9,
    assignedBy: {
      frontmatter: 2,
      folder: 1,
      rules: [
        { rule: 1, include: ["docs/**", h], docs: 3 },
        { rule: 2, include: [h], docs: 3 },
      ],
    },
    ownCounts: true,
    differences: [dimension("heading.case.h2plus", h, file)],
    commonSections: [{ name: h, displayName: h, docs: 3, share: 0.3 }],
  };
  return {
    prod: {
      branch: h,
      ref: `refs/remotes/${h}`,
      commit: "<b>`|x[y](z)",
      committedAt: h,
    },
    settings: {
      threshold: 0.8,
      minDocs: 5,
      docTypeMinDocs: 5,
      frontmatterKey: h,
    },
    recency: { kind: "weighted", halfLifeDays: 730, complete: true },
    totals: {
      listedDocs: 9,
      analysedDocs: 9,
      skipped: 0,
      nonEnglish: 0,
      tooLarge: 0,
      missing: 0,
      untypedDocs: 0,
    },
    tooFewDocs: undefined,
    conventionCount: 4,
    // Each of the four sentences a chosen term can have.
    teamTerms: [
      term(false, "term.x"),
      term(false, "term.x.before-noun", "term.x.elsewhere"),
      term(false),
      term(true),
    ],
    evidenceUnavailableDocs: 0,
    repo: {
      docs: 9,
      dimensions: [
        dimension(h, "plain", file),
        dimension("heading.case.h1", h, file),
        dimension(`code.lang-name.${h}`, h, file),
        dimension(`term.${h}.verb`, h, file),
        marker,
        noClear,
      ],
      commonSections: [
        { name: h, displayName: h, docs: 4, share: 0.4 },
        {
          name: h,
          displayName: `{{% heading "${h}" %}}`,
          docs: 4,
          share: 0.4,
        },
      ],
    },
    docTypes: [docType, docType],
  };
}

function tree(markdown: string) {
  return unified().use(remarkParse).use(remarkGfm).parse(markdown);
}

/** Node types that repo text must never create. */
const FORBIDDEN: ReadonlySet<string> = new Set([
  "html",
  "image",
  "imageReference",
  "linkReference",
  "definition",
  "emphasis",
  "strong",
  "delete",
]);

it.each(HOSTILE.map((h) => [h.slice(0, 30), h] as const))(
  "keeps hostile text %j as plain text",
  (_label, h) => {
    const root = tree(renderReportMarkdown(hostileReport(h)));
    const bad: string[] = [];
    const urls: string[] = [];
    const headings: number[] = [];
    let tables = 0;
    let text = "";
    visit(root, (node, _index, parent) => {
      if (FORBIDDEN.has(node.type)) bad.push(node.type);
      if (node.type === "list" && parent?.type === "listItem")
        bad.push("nested list");
      if (node.type === "link") urls.push(node.url);
      if (node.type === "heading") headings.push(node.depth);
      if (node.type === "text" || node.type === "inlineCode")
        text += node.value.replaceAll(String.fromCodePoint(0x200b), "");
      if (node.type === "table") {
        tables += 1;
        const width = node.children[0]?.children.length ?? 0;
        expect(width).toBeGreaterThan(0);
        for (const row of node.children) {
          expect(row.children, "table row width").toHaveLength(width);
        }
      }
    });
    expect(bad).toEqual([]);
    expect(tables).toBeGreaterThan(3);
    expect(headings.filter((depth) => depth === 1)).toHaveLength(1);
    expect(headings.filter((depth) => depth === 3)).toHaveLength(2);
    // The only links are the evidence links, each to the encoded path.
    expect(urls.length).toBeGreaterThan(0);
    const url = `${encodedPath(`docs/${h}/a b.md`)}#L4`;
    expect(urls.filter((found) => found !== url)).toEqual([]);

    const visible = expectedVisible(h);
    expect(text).toContain(visible);
    // Section names start with an upper-cased first letter.
    expect(text).toContain(Array.from(visible).slice(1).join(""));
    expect(text).toContain(expectedVisible(`docs/${h}/a b.md line 4`));
    expect(text).toContain(`${visible}: used in 1 of the 2 docs`);
    // Branch, doc type heading and frontmatter key each show it too.
    expect(text.split(visible).length).toBeGreaterThan(5);
  },
);

it("escapes the first and last of each character range", () => {
  const unit = String.fromCodePoint(0x1f);
  const c1 = String.fromCodePoint(0x9f);
  const surrogate = String.fromCodePoint(0xdfff);
  expect(escapeMarkdownText(`a${unit}b${c1}c${surrogate}`)).toBe(
    `a b c${FFFD}`,
  );
  expect(escapeMarkdownText("0. x")).toBe("0\\. x");
  expect(escapeMarkdownText("9. x")).toBe("9\\. x");
});

it("counts the length limit before it adds escapes and autolink breaks", () => {
  expect(escapeMarkdownText("*@".repeat(100))).not.toContain(ELLIPSIS);
});

describe("code spans from repo text", () => {
  it("keeps a marker, a heading key and a language name inside code spans", () => {
    const spelling = "`x` | <b>*y*</b>\n# H";
    const key = '{{% heading "a`b|c" %}}';
    const base = hostileReport("plain");
    const report: HouseStyleReport = {
      ...base,
      repo: {
        ...base.repo,
        dimensions: [
          {
            ...dimension("admonition.syntax", "github-alert", "a.md"),
            values: [{ ...value("github-alert", "a.md"), spelling }],
          },
          dimension("code.lang-name.x`y", "a`|b|", "a.md"),
        ],
        commonSections: [{ name: key, displayName: key, docs: 5, share: 0.5 }],
      },
      docTypes: [],
    };
    const root = tree(renderReportMarkdown(report));
    const codes: string[] = [];
    const bad: string[] = [];
    visit(root, (node) => {
      if (node.type === "inlineCode") codes.push(node.value);
      if (FORBIDDEN.has(node.type)) bad.push(node.type);
    });
    expect(bad).toEqual([]);
    expect(codes).toEqual(
      expect.arrayContaining(["`x` | <b>*y*</b> # H", "a`|b|", "x`y", key]),
    );
  });
});

describe("renderReportMarkdown example link text", () => {
  it("keeps a crafted path inside one link, with no code, image or HTML", () => {
    const file = "docs/a](http://e.x) `b` \u001b[31mc.md";
    const base = hostileReport("plain");
    const report: HouseStyleReport = {
      ...base,
      repo: {
        ...base.repo,
        commonSections: [],
        dimensions: [
          {
            ...dimension("heading.case.h1", "title", file),
            values: [
              { ...value("title", file), evidence: [{ file, line: 4 }] },
            ],
          },
        ],
      },
      docTypes: [],
    };
    const markdown = renderReportMarkdown(report);
    expect(markdown).not.toContain("\u001b");
    const root = tree(markdown);
    const urls: string[] = [];
    const linkTexts: string[] = [];
    const bad: string[] = [];
    visit(root, (node) => {
      if (node.type === "link") {
        urls.push(node.url);
        for (const child of node.children) {
          if (child.type === "text")
            linkTexts.push(
              child.value.replaceAll(String.fromCodePoint(0x200b), ""),
            );
          else bad.push(`${child.type} inside link`);
        }
      }
      if (
        node.type === "html" ||
        node.type === "image" ||
        node.type === "inlineCode" ||
        node.type === "emphasis" ||
        node.type === "strong"
      )
        bad.push(node.type);
    });
    expect(bad).toEqual([]);
    expect(urls).toEqual([`${encodedPath(file)}#L4`]);
    expect(linkTexts).toHaveLength(1);
    expect(linkTexts[0]).toContain("a](http://e.x) `b` ");
    expect(linkTexts[0]).toMatch(/c\.md line 4$/);
  });
});
