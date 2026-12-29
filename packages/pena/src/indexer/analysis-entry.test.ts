import { describe, expect, it } from "vitest";
import type {
  AnalysedDoc,
  DocAnalysis,
  SkippedAnalysis,
} from "./doc-analysis.js";
import { parseDocAnalysis } from "./analysis-entry.js";
import { acceptedBreaks } from "../test-support/refused-fields.js";

type Json = Record<string, unknown>;

function analysed(): AnalysedDoc {
  return {
    kind: "analysed",
    syntax: "markdown",
    frontmatter: {
      format: "yaml",
      fields: [
        ["title", "Set up the app"],
        ["type", "guide"],
      ],
    },
    observations: [
      {
        dimension: "term.sign-in",
        value: "log-in",
        range: { start: 10, end: 16 },
        line: 2,
        // Spaces around the text are kept.
        text: "  Use log-in to start. ",
      },
      {
        dimension: "heading.case.h1",
        value: "title",
        range: { start: 0, end: 9 },
        line: 1,
        text: "Set Up The App",
      },
      {
        dimension: "heading.case.h2plus",
        value: "title",
        range: { start: 30, end: 44 },
        line: 5,
        text: "Install Docker Now",
      },
      {
        dimension: "heading.case.h2plus",
        value: "sentence",
        // An empty range is allowed.
        range: { start: 50, end: 50 },
        line: 7,
        text: "Next steps",
      },
    ],
    titleHeadings: [
      { observation: 1, keys: ["app", "set"] },
      { observation: 2, keys: ["docker"] },
    ],
    wordCase: [
      ["docker", 3, 1],
      ["tulis", 0, 7],
    ],
    wordForms: [["docker", "Docker", 3, 1, 2]],
    problems: [
      { extractorId: "term.synonym", kind: "bad-finding", count: 2 },
      { extractorId: "term.synonym", kind: "too-many", count: 1 },
      { extractorId: "term.verb-noun", kind: "too-many", count: 1 },
    ],
    templates: [],
  };
}

function viaJson(value: unknown): DocAnalysis | undefined {
  return parseDocAnalysis(JSON.parse(JSON.stringify(value)) as unknown);
}

/** A JSON copy of the analysed doc, changed by `edit`, then parsed. */
function parseEdited(edit: (json: Json) => void): DocAnalysis | undefined {
  const json = JSON.parse(JSON.stringify(analysed())) as Json;
  edit(json);
  return parseDocAnalysis(json);
}

function skipped(extra: Json = {}): Json {
  return { kind: "skipped", syntax: "mdx", reason: "invalid-mdx", ...extra };
}

/** The object at a path such as "observations.0.range". */
function at(json: Json, path: string): Json {
  let found = json;
  for (const key of path.split(".")) {
    found = found[key] as Json;
  }
  return found;
}

const COUNTS = [
  -1,
  1.5,
  Number.MAX_SAFE_INTEGER + 1,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  "1",
  null,
];
const NOT_OBJECTS = [null, 5, "text", true, []];
const NOT_LISTS = [null, 5, "text", {}];

describe("round trip", () => {
  it("keeps a full analysed doc", () => {
    expect(viaJson(analysed())).toEqual(analysed());
    const frontmatter = { format: "toml", fields: [["title", "Set up"]] };
    const toml = { ...analysed(), frontmatter };
    expect(viaJson(toml)).toEqual(toml);
  });

  it("parses a missing frontmatter key as undefined", () => {
    const doc: AnalysedDoc = { ...analysed(), frontmatter: undefined };
    const json = JSON.parse(JSON.stringify(doc)) as Json;
    expect(Object.hasOwn(json, "frontmatter")).toBe(false);
    const result = parseDocAnalysis(json);
    expect(result).toEqual(doc);
    expect(result?.kind === "analysed" && result.frontmatter).toBeUndefined();
  });

  it.each([
    "invalid-mdx",
    "too-deep",
    "non-english",
    "preparation-error",
  ] as const)("keeps a skipped doc (%s)", (reason) => {
    const doc: SkippedAnalysis = {
      kind: "skipped",
      syntax: "mdx",
      reason,
      message: "Unexpected end",
      line: 3,
      column: 9,
    };
    expect(viaJson(doc)).toEqual(doc);
  });

  it("keeps a skipped doc with no message, line or column", () => {
    const doc: SkippedAnalysis = {
      kind: "skipped",
      syntax: "markdown",
      reason: "non-english",
      message: undefined,
      line: undefined,
      column: undefined,
    };
    expect(viaJson(doc)).toEqual(doc);
  });

  it("returns a fresh copy without extra keys", () => {
    const json = JSON.parse(JSON.stringify(analysed())) as Json;
    const result = parseDocAnalysis(json);
    expect(result).not.toBe(json);
    if (result?.kind !== "analysed") {
      throw new Error("expected analysed");
    }
    for (const [key, part] of Object.entries(result)) {
      expect(Object.isFrozen(part) || key === "frontmatter", key).toBe(true);
      expect(typeof part === "string" || part !== json[key], key).toBe(true);
    }
    expect(result.observations[0]).not.toBe(at(json, "observations.0"));
    expect(Object.keys(result).sort()).toEqual([
      "frontmatter",
      "kind",
      "observations",
      "problems",
      "syntax",
      "templates",
      "titleHeadings",
      "wordCase",
      "wordForms",
    ]);
    expect(Object.keys(result.observations[0] ?? {}).sort()).toEqual([
      "dimension",
      "line",
      "range",
      "text",
      "value",
    ]);
  });

  it("returns a fresh copy of a skipped doc", () => {
    const json = skipped({ message: "x" });
    const result = parseDocAnalysis(json);
    expect(result).not.toBe(json);
    expect(Object.keys(result ?? {}).sort()).toEqual([
      "column",
      "kind",
      "line",
      "message",
      "reason",
      "syntax",
    ]);
  });

  it("keeps each text at its limit", () => {
    for (const [path, key, length] of [
      ["observations.0", "value", 200],
      ["observations.0", "text", 300],
      ["frontmatter.fields.0", "0", 1_000],
      ["frontmatter.fields.0", "1", 1_000],
    ] as const) {
      const text = "a".repeat(length);
      const result = parseEdited((j) => (at(j, path)[key] = text));
      expect(result, `${path}.${key}`).toBeDefined();
    }
    const message = "m".repeat(500);
    expect(parseDocAnalysis(skipped({ message }))).toBeDefined();
  });
});

describe("refuses", () => {
  /** The analysed doc with one title heading and one word case entry. */
  function good(): Json {
    const json = JSON.parse(JSON.stringify(analysed())) as Json;
    json["titleHeadings"] = [{ observation: 1, keys: ["app", "set"] }];
    json["wordCase"] = [["docker", 3, 1]];
    return json;
  }

  it("anything that is not a plain object", () => {
    class Fake {
      kind = "skipped";
      syntax = "mdx";
      reason = "invalid-mdx";
    }
    for (const value of [undefined, ...NOT_OBJECTS, [analysed()], new Fake()]) {
      expect(parseDocAnalysis(value)).toBeUndefined();
    }
  });

  it("a missing or wrong field of an analysed doc", () => {
    const wrong = {
      kind: ["other", "constructor", 1, null],
      syntax: ["rst", 1, null],
      frontmatter: [undefined, ...NOT_OBJECTS],
      "frontmatter.format": ["json", 1, null],
      "frontmatter.fields": NOT_LISTS,
      "frontmatter.fields.0": [null, "ab", ["a"], ["a", "b", "c"]],
      "frontmatter.fields.0.0": [1, null, "k".repeat(1_001)],
      "frontmatter.fields.0.1": [1, null, "v".repeat(1_001)],
      observations: NOT_LISTS,
      problems: NOT_LISTS,
      templates: NOT_LISTS,
      titleHeadings: NOT_LISTS,
      wordCase: NOT_LISTS,
      wordForms: NOT_LISTS,
    };
    const optional = ["frontmatter", "frontmatter.fields.0"];
    expect(
      acceptedBreaks(parseDocAnalysis, good(), wrong, optional),
    ).toStrictEqual([]);
  });

  it("a missing or wrong field of an observation", () => {
    const wrong = {
      "observations.0": NOT_OBJECTS,
      "observations.0.dimension": ["Not A Check", "", 5, null],
      "observations.0.value": [
        "",
        "a".repeat(201),
        "a\u0000b",
        "a\u001fb",
        "a\u007fb",
        5,
        null,
      ],
      "observations.0.text": ["a".repeat(301), 5, null],
      "observations.0.line": [0, ...COUNTS],
      "observations.0.range": [null, 5, [1, 2]],
      // The good range is from 10 to 16.
      "observations.0.range.start": [17, ...COUNTS],
      "observations.0.range.end": [9, ...COUNTS],
      // A title heading points at this one, so it has to stay a heading.
      "observations.1.dimension": ["term.sign-in"],
      // Every item is checked, not only the first.
      "observations.3.line": [0],
    };
    const optional = ["observations.0"];
    expect(
      acceptedBreaks(parseDocAnalysis, good(), wrong, optional),
    ).toStrictEqual([]);
  });

  it("a missing or wrong field of a problem or a title heading", () => {
    const manyKeys = Array.from(
      { length: 51 },
      (_, i) => "k" + String(i).padStart(3, "0"),
    );
    const wrong = {
      "problems.0": NOT_OBJECTS,
      "problems.0.extractorId": ["X", "", 2, null],
      "problems.0.kind": ["boom", "constructor", 1, null],
      "problems.0.count": [0, ...COUNTS],
      "problems.1.count": [0],
      "titleHeadings.0": NOT_OBJECTS,
      // 0 is no heading, 3 is in sentence case and 4 is past the end.
      "titleHeadings.0.observation": [0, 3, 4, ...COUNTS],
      "titleHeadings.0.keys": [
        [],
        ["b", "a"],
        ["a", "a"],
        manyKeys,
        ...NOT_LISTS,
      ],
      "titleHeadings.0.keys.0": ["", "a".repeat(101), 1, null],
      "titleHeadings.0.keys.1": ["s".repeat(101)],
    };
    const optional = [
      "problems.0",
      "titleHeadings.0",
      "titleHeadings.0.keys.0",
      "titleHeadings.0.keys.1",
    ];
    expect(
      acceptedBreaks(parseDocAnalysis, good(), wrong, optional),
    ).toStrictEqual([]);
  });

  it("a missing or wrong part of a word case or word form entry", () => {
    const wrong = {
      "wordCase.0": [{}, "a", null, ["a", 1], ["a", 1, 1, 1]],
      "wordCase.0.0": ["", "a".repeat(101), 1, null],
      "wordCase.0.1": COUNTS,
      "wordCase.0.2": COUNTS,
      "wordForms.0": [
        {},
        null,
        ["docker", "Docker", 3, 0],
        ["docker", "Docker", 3, 0, 0, 1],
      ],
      "wordForms.0.0": ["", "dock", 1, null],
      "wordForms.0.1": ["", "Podman", "Docker\n", 5, null],
      "wordForms.0.2": [0, ...COUNTS],
      "wordForms.0.3": COUNTS,
      "wordForms.0.4": COUNTS,
    };
    const optional = ["wordCase.0", "wordForms.0"];
    expect(
      acceptedBreaks(parseDocAnalysis, good(), wrong, optional),
    ).toStrictEqual([]);
  });

  it("an extra key in any object", () => {
    for (const path of [
      "observations.0",
      "observations.0.range",
      "titleHeadings.0",
      "frontmatter",
      "problems.0",
    ]) {
      const result = parseEdited((j) => (at(j, path)["extra"] = 1));
      expect(result, path).toBeUndefined();
    }
    expect(parseEdited((j) => (j["extra"] = 1))).toBeUndefined();
    // A key of the other kind of doc.
    expect(parseEdited((j) => (j["message"] = "x"))).toBeUndefined();
    expect(parseDocAnalysis(skipped({ extra: 1 }))).toBeUndefined();
    expect(parseDocAnalysis(skipped({ observations: [] }))).toBeUndefined();
  });

  it("frontmatter keys or problems that repeat", () => {
    const fields = [
      ["a", "1"],
      ["b", "1"],
      ["a", "2"],
    ];
    expect(
      parseEdited((j) => (at(j, "frontmatter")["fields"] = fields)),
    ).toBeUndefined();
    const problem = { extractorId: "term.synonym", kind: "threw", count: 1 };
    expect(
      parseEdited((j) => (j["problems"] = [problem, { ...problem }])),
    ).toBeUndefined();
  });

  it.each([
    ["that repeat", 1, 1],
    ["that decrease", 2, 1],
  ])("title heading indexes %s", (_name, first, second) => {
    const headings = [first, second].map((observation) => ({
      observation,
      keys: ["a"],
    }));
    expect(parseEdited((j) => (j["titleHeadings"] = headings))).toBeUndefined();
  });

  it("word case keys that are unsorted or repeat", () => {
    for (const keys of [
      ["b", "a"],
      ["a", "a"],
    ]) {
      const entries = keys.map((key) => [key, 1, 1]);
      expect(parseEdited((j) => (j["wordCase"] = entries))).toBeUndefined();
    }
  });

  describe("word forms", () => {
    const withForms = (forms: unknown): DocAnalysis | undefined =>
      parseEdited((j) => (j["wordForms"] = forms));

    it("accepts valid forms, marked and capitalised", () => {
      expect(
        withForms([
          ["docker", "Docker", 3, 0, 0],
          ["gitlab", "GitLab", 4, 5, 9],
          ["self-managed", "Self-Managed", 3, 0, 0],
          ["ssh", "SSH", 2, 2, 0],
        ]),
      ).toBeDefined();
    });

    const long = "D" + "o".repeat(100);
    it.each([
      ["that is too long", [[long.toLowerCase(), long, 3, 0, 0]]],
      ["that is empty, as is its key", [["", "", 3, 0, 0]]],
      // The key matches the form, so only the control character refuses it.
      ["with a control character", [["docker\n", "Docker\n", 3, 0, 0]]],
      ["marked less often than used", [["gitlab", "GitLab", 4, 3, 0]]],
      [
        "out of order",
        [
          ["gitlab", "GitLab", 4, 4, 0],
          ["docker", "Docker", 3, 0, 0],
        ],
      ],
      [
        "that repeats",
        [
          ["docker", "Docker", 3, 0, 0],
          ["docker", "Docker", 3, 0, 0],
        ],
      ],
    ])("a form %s", (_name, forms) => {
      expect(withForms(forms)).toBeUndefined();
    });
  });

  it("a missing or wrong field of a skipped doc", () => {
    const good = skipped({ message: "x", line: 3, column: 9 });
    const wrong = {
      kind: ["other", 1, null],
      syntax: ["rst", 1, null],
      reason: ["time-limit", "sad", "constructor", 1, null],
      message: ["m".repeat(501), 5, null],
      line: [0, ...COUNTS],
      column: [0, ...COUNTS],
    };
    const optional = ["message", "line", "column"];
    expect(
      acceptedBreaks(parseDocAnalysis, good, wrong, optional),
    ).toStrictEqual([]);
  });
});
