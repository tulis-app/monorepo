import { expectLinearTime } from "@tulis-app/testkit";
import { describe, expect, it } from "vitest";
import { makeFlag } from "../test-support/flags.js";
import { acceptedBreaks } from "../panel/test-support/refused-fields.js";
import {
  MAX_SHOWN_LENGTH,
  parseReply,
  parseRequest,
  parseSetup,
  type EvidenceSubject,
} from "./messages.js";
import { MAX_COUNTED_CHECKS } from "./count-messages.js";

const LONGEST = "a".repeat(32_768);
const NUL = String.fromCodePoint(0);
const SHOWN = "s".repeat(MAX_SHOWN_LENGTH);
const PART = "p".repeat(1_000);
const SHA1 = "0123456789abcdef".repeat(3).slice(0, 40);
const SHA256 = "0123456789abcdef".repeat(4);

const NOT_OBJECTS = [undefined, null, 1, "text", true, []];
const UNKNOWN = ["other", "constructor", "__proto__", "toString", 1];
const PATHS = ["", `a${NUL}b`, `${LONGEST}a`, 1, null, ["a"], undefined];
const COUNTS = [
  -1,
  1.5,
  Number.MAX_SAFE_INTEGER + 1,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  "1",
  null,
  undefined,
];
const BOOLEANS = [undefined, null, 0, 1, "true", "false", {}];
const TEXTS = [undefined, null, 1, true, ["a"], {}];
const LONG_SHOWN = [...TEXTS, `${SHOWN}s`];
const PARTS = ["", `${PART}p`, 1, null, ["a"], undefined];
const BLOBS = [
  "",
  SHA1.slice(1),
  `${SHA1}a`,
  SHA256.slice(1),
  `${SHA256}a`,
  SHA1.toUpperCase(),
  `${SHA1.slice(1)}g`,
  `${SHA1}\n`,
  "HEAD",
  1,
  undefined,
];

/** The values a field may not have, for a field that may be undefined. */
function set(values: readonly unknown[]): unknown[] {
  return values.filter((value) => value !== undefined);
}

function without(value: object, key: string): object {
  return Object.fromEntries(
    Object.entries(value).filter(([name]) => name !== key),
  );
}

function reads(value: unknown): void {
  expect(parseReply(value)).toStrictEqual(value);
}

const place = (line: number, character: number) => ({ line, character });
const reply = (kind: string, outcome: unknown) => ({ kind, id: 1, outcome });
const checkReply = (outcome: unknown) => reply("check-reply", outcome);
const checkedPage = (flags: unknown) =>
  checkReply({ kind: "checked", lines: "all", flags, notes: ["a note"] });
const failed = { kind: "failed", problem: "other", errorName: "TypeError" };

const VALUE_SUBJECT: EvidenceSubject = {
  kind: "value",
  dimension: "term.a",
  value: "b",
  docType: undefined,
};
const TEMPLATE_SUBJECT: EvidenceSubject = { kind: "template", hash: "abc" };
const LONGEST_SUBJECT: EvidenceSubject = {
  kind: "value",
  dimension: PART,
  value: PART,
  docType: PART,
};

/** Every wrong part of a failed outcome, for each kind of reply that has one. */
const FAILURE = {
  "outcome.kind": [],
  "outcome.problem": ["new", "constructor", "__proto__", "toString", 1],
  "outcome.errorName": [
    "",
    "a".repeat(65),
    "Type Error",
    "Error: secret",
    "Error\n",
    1,
    null,
  ],
};

/** Every wrong part of a subject, for a request and for a flag's evidence. */
function subjectBreaks(at: string, good: EvidenceSubject) {
  const own =
    good.kind === "template"
      ? { [`${at}.hash`]: PARTS }
      : {
          [`${at}.dimension`]: PARTS,
          [`${at}.value`]: PARTS,
          [`${at}.docType`]: set(PARTS),
        };
  return {
    [at]: [...NOT_OBJECTS, {}, { kind: "other", hash: "a" }],
    [`${at}.kind`]: UNKNOWN,
    ...own,
  };
}

describe("parseSetup", () => {
  it("accepts a git path or none, without extra keys", () => {
    for (const gitPath of ["/usr/bin/git", LONGEST, undefined]) {
      expect(parseSetup({ gitPath, more: 1 })).toStrictEqual({ gitPath });
    }
  });

  it("refuses anything else", () => {
    for (const value of [...NOT_OBJECTS, {}]) {
      expect(parseSetup(value)).toBeUndefined();
    }
    const wrong = { gitPath: set(PATHS) };
    expect(acceptedBreaks(parseSetup, { gitPath: "g" }, wrong)).toStrictEqual(
      [],
    );
  });
});

describe("parseRequest", () => {
  const index = { kind: "index", id: 0, folder: "/docs" };
  const check = {
    kind: "check",
    id: 0,
    folder: "/docs",
    file: "/docs/page.md",
    text: "# Title\n",
    count: true,
    whole: false,
  };
  const evidence = {
    kind: "evidence",
    id: 1,
    folder: "/docs",
    file: "/docs/a.md",
    subject: VALUE_SUBJECT,
  };
  const example = {
    kind: "example",
    id: 2,
    folder: "/docs",
    file: "guides/a.md",
    blob: SHA1,
  };

  it("accepts each request, at the limits too, as a fresh object", () => {
    const far = { id: Number.MAX_SAFE_INTEGER, folder: LONGEST };
    for (const value of [
      index,
      { ...index, ...far },
      check,
      { ...check, ...far, file: LONGEST, count: false, whole: true },
      // No limit on the text: the worker answers for a page that is too big.
      { ...check, text: "" },
      { ...check, text: `a${NUL}b` },
      { ...check, text: "a".repeat(5_000_000) },
      evidence,
      { ...evidence, subject: TEMPLATE_SUBJECT },
      { ...evidence, subject: LONGEST_SUBJECT, file: LONGEST },
      { ...evidence, subject: { kind: "template", hash: PART } },
      example,
      { ...example, blob: SHA256, file: LONGEST },
    ]) {
      const padded = { ...value, more: 1 };
      const parsed = parseRequest(padded);
      expect(parsed).toStrictEqual(value);
      expect(parsed).not.toBe(padded);
    }
    const padded = { ...evidence, subject: { ...VALUE_SUBJECT, more: 1 } };
    expect(parseRequest(padded)).toStrictEqual(evidence);
  });

  it("refuses a missing or wrong field of a check request", () => {
    for (const value of NOT_OBJECTS) {
      expect(parseRequest(value)).toBeUndefined();
    }
    const wrong = {
      kind: ["checks", ...UNKNOWN],
      id: COUNTS,
      folder: PATHS,
      file: PATHS,
      text: TEXTS,
      count: BOOLEANS,
      whole: BOOLEANS,
    };
    expect(acceptedBreaks(parseRequest, check, wrong)).toStrictEqual([]);
  });

  it("refuses a missing or wrong field of an index request", () => {
    const wrong = { kind: ["check", ...UNKNOWN], id: COUNTS, folder: PATHS };
    expect(acceptedBreaks(parseRequest, index, wrong)).toStrictEqual([]);
  });

  it("refuses a missing or wrong field of an evidence request", () => {
    for (const subject of [VALUE_SUBJECT, TEMPLATE_SUBJECT]) {
      const good = { ...evidence, subject };
      const wrong = {
        kind: [],
        id: [],
        folder: [],
        file: PATHS,
        ...subjectBreaks("subject", subject),
      };
      const found = acceptedBreaks(parseRequest, good, wrong);
      expect(found, subject.kind).toStrictEqual([]);
    }
  });

  it("refuses a missing or wrong field of an example request", () => {
    const wrong = { kind: [], id: [], folder: [], file: PATHS, blob: BLOBS };
    expect(acceptedBreaks(parseRequest, example, wrong)).toStrictEqual([]);
  });
});

describe("parseReply for an indexing", () => {
  const indexed = {
    kind: "indexed",
    docs: 2,
    conventions: 0,
    ms: 1.5,
    tooFewDocs: { found: 2, needed: 5 },
    shallow: true,
  };
  const good = reply("index-reply", indexed);

  it("accepts it, at the limits too, without extra keys", () => {
    reads(good);
    reads(
      reply("index-reply", {
        kind: "indexed",
        docs: 0,
        conventions: 0,
        ms: 0,
        tooFewDocs: undefined,
        shallow: false,
      }),
    );
    const padded = reply("index-reply", { ...indexed, more: 1 });
    expect(parseReply({ ...padded, more: 1 })).toStrictEqual(good);
  });

  it("refuses a missing or wrong field", () => {
    for (const value of NOT_OBJECTS) {
      expect(parseReply(value)).toBeUndefined();
    }
    const wrong = {
      kind: ["index", ...UNKNOWN],
      id: COUNTS,
      outcome: [...NOT_OBJECTS, {}],
      "outcome.kind": ["done", ...UNKNOWN],
      "outcome.docs": COUNTS,
      "outcome.conventions": COUNTS,
      "outcome.ms": [-0.1, Number.NaN, Number.POSITIVE_INFINITY, "1", null],
      "outcome.tooFewDocs": [null, {}, 1],
      "outcome.tooFewDocs.found": [...COUNTS, 5, 6],
      "outcome.tooFewDocs.needed": [...COUNTS, "5", 2],
      "outcome.shallow": BOOLEANS,
    };
    expect(acceptedBreaks(parseReply, good, wrong)).toStrictEqual([]);
  });
});

describe("parseReply for a failure", () => {
  it("accepts every problem, and an error name only for another one", () => {
    for (const problem of [
      "not-a-repo",
      "repo-refused",
      "folder-gone",
      "no-git",
      "no-prod-branch",
      "no-branches",
      "team-file",
      "other",
    ]) {
      const outcome = { kind: "failed", problem, errorName: undefined };
      reads(reply("index-reply", outcome));
    }
    reads(reply("index-reply", { ...failed, errorName: "a".repeat(64) }));
    const teamFile = { ...failed, problem: "team-file" };
    expect(parseReply(reply("index-reply", teamFile))).toBeUndefined();
  });

  it.each([
    "index-reply",
    "check-reply",
    "evidence-reply",
    "example-reply",
    "clear-reply",
  ])("reads and checks one in a %s", (kind) => {
    const padded = reply(kind, { ...failed, more: 1 });
    expect(parseReply(padded)).toStrictEqual(reply(kind, failed));
    const good = reply(kind, { ...failed, errorName: undefined });
    expect(acceptedBreaks(parseReply, good, FAILURE)).toStrictEqual([]);
  });
});

describe("parseReply for a checked page", () => {
  const edit = {
    start: place(1, 3),
    end: place(5, 3),
    before: "login",
    after: "log in",
  };
  const fix = {
    kind: "edits",
    title: 'Tulis: change to "log in"',
    edits: [edit],
    order: 2,
    check: "term.login.verb",
  };
  const count = { text: "log in", docs: 0 };
  const evidence = { subject: VALUE_SUBJECT, counts: [count] };
  const { details } = makeFlag();
  const flag = {
    ...makeFlag({ level: "hint", start: place(1, 3), end: place(5, 3) }),
    fix,
    evidence,
    dismiss: "term.sign-in",
    term: "log-in",
  };
  const good = checkedPage([flag]);
  const withFlag = (changed: object) => checkedPage([{ ...flag, ...changed }]);
  const withFix = (changed: object) =>
    withFlag({ fix: { ...fix, ...changed } });
  const withEdit = (changed: object) =>
    withFix({ edits: [{ ...edit, ...changed }] });
  const refused = (value: unknown) => {
    expect(parseReply(value)).toBeUndefined();
  };

  it("accepts it with each choice, and at the limits", () => {
    reads(good);
    reads(
      checkReply({ kind: "checked", lines: "changed", flags: [], notes: [] }),
    );
    reads(
      checkedPage([flag, makeFlag({ start: place(0, 9), end: place(1, 0) })]),
    );
    reads(
      checkReply({
        kind: "checked",
        lines: "all",
        flags: [],
        notes: Array.from({ length: 20 }, () => "a"),
      }),
    );
    const far = Number.MAX_SAFE_INTEGER;
    reads(withFlag({ start: place(far, 0), end: place(far, far) }));
    for (const order of [1, 2, 3]) reads(withFix({ order }));
    reads(withFix({ check: undefined }));
    reads(withFlag({ fix: { kind: "none" } }));
    const longest = `${"a".repeat(63)}.${"b".repeat(64)}`;
    for (const dismiss of [longest, undefined]) reads(withFlag({ dismiss }));
    for (const term of [undefined, "a", "log-in-2", "a".repeat(64)]) {
      reads(withFlag({ term }));
    }
    reads(
      withFlag({
        details: {
          name: SHOWN,
          youWrote: SHOWN,
          target: { kind: "suggestion", text: SHOWN },
          usedIn: undefined,
        },
      }),
    );
    reads(withFlag({ details: { ...details, usedIn: SHOWN } }));
    reads(withFix({ title: SHOWN }));
    const long = "a".repeat(20_000);
    reads(withEdit({ before: long }));
    reads(withEdit({ after: long }));
    reads(withFlag({ evidence: undefined }));
    reads(withFlag({ evidence: { subject: TEMPLATE_SUBJECT, counts: [] } }));
    reads(
      withFlag({
        evidence: {
          subject: LONGEST_SUBJECT,
          counts: Array(5).fill({ text: SHOWN, docs: 0 }),
        },
      }),
    );
  });

  it("drops extra keys at every level", () => {
    const more = { more: 1 };
    const pad = (value: object) => ({ ...value, ...more });
    const padded = {
      ...flag,
      ...more,
      start: pad(flag.start),
      end: pad(flag.end),
      details: pad({ ...details, target: pad(details.target) }),
      fix: pad({ ...fix, edits: [pad({ ...edit, start: pad(edit.start) })] }),
      evidence: pad({ ...evidence, counts: [pad(count)] }),
    };
    const page = { kind: "checked", lines: "all", notes: ["a note"] };
    const checked = pad({ ...page, flags: [padded] });
    expect(parseReply(pad(checkReply(checked)))).toStrictEqual(good);
    const none = withFlag({ fix: { ...fix, kind: "none" } });
    expect(parseReply(none)).toStrictEqual(withFlag({ fix: { kind: "none" } }));
    // A flag may leave out what only some flags have.
    const bare = without(without(flag, "dismiss"), "term");
    expect(parseReply(checkedPage([bare]))).toStrictEqual(
      withFlag({ dismiss: undefined, term: undefined }),
    );
  });

  it("refuses a missing or wrong field of the page", () => {
    const wrong = {
      kind: ["index-reply"],
      id: COUNTS,
      outcome: NOT_OBJECTS,
      "outcome.kind": ["done", ...UNKNOWN],
      "outcome.lines": ["some", 1],
      "outcome.flags": [undefined, null, 1, "", "text", {}],
      "outcome.notes": [
        undefined,
        "a",
        [1],
        [`${SHOWN}s`],
        Array.from({ length: 21 }, () => "a"),
      ],
      "outcome.flags.0": NOT_OBJECTS,
    };
    const optional = ["outcome.flags.0"];
    expect(acceptedBreaks(parseReply, good, wrong, optional)).toStrictEqual([]);
  });

  it("refuses a missing or wrong field of a flag", () => {
    const at = "outcome.flags.0";
    const wrong = {
      [`${at}.level`]: ["weak", undefined],
      [`${at}.start`]: [0, null, {}],
      [`${at}.start.line`]: COUNTS,
      [`${at}.start.character`]: COUNTS,
      [`${at}.end`]: [0, null, {}],
      [`${at}.end.line`]: COUNTS,
      [`${at}.end.character`]: COUNTS,
      [`${at}.details`]: NOT_OBJECTS,
      [`${at}.details.name`]: LONG_SHOWN,
      [`${at}.details.youWrote`]: LONG_SHOWN,
      [`${at}.details.target`]: NOT_OBJECTS,
      [`${at}.details.target.kind`]: UNKNOWN,
      [`${at}.details.target.text`]: LONG_SHOWN,
      [`${at}.details.usedIn`]: set(LONG_SHOWN),
      [`${at}.dismiss`]: [
        "",
        "term",
        "Term.a",
        "term.a b",
        "a.b.c.d.e",
        `${"a".repeat(64)}.${"b".repeat(64)}`,
        null,
        1,
        ["term.a"],
      ],
      [`${at}.term`]: ["", "A", "a b", "a--b", "a".repeat(65), 1, null],
    };
    const optional = [`${at}.dismiss`, `${at}.term`];
    expect(acceptedBreaks(parseReply, good, wrong, optional)).toStrictEqual([]);
  });

  it("refuses a missing or wrong field of a fix or an edit", () => {
    const at = "outcome.flags.0.fix";
    const wrong = {
      // Only the editor can say that a fix is outdated.
      [at]: [...NOT_OBJECTS, {}, { kind: "outdated" }],
      [`${at}.kind`]: ["replace", "outdated", ...UNKNOWN],
      [`${at}.title`]: LONG_SHOWN,
      [`${at}.edits`]: [undefined, null, 1, "text", {}, []],
      [`${at}.order`]: [undefined, null, 0, 4, 1.5, "1", true],
      [`${at}.check`]: [null, 1, "", "login", "term.Not an ID", {}],
      [`${at}.edits.0`]: NOT_OBJECTS,
      [`${at}.edits.0.start`]: [0, null, {}],
      [`${at}.edits.0.start.line`]: COUNTS,
      [`${at}.edits.0.start.character`]: COUNTS,
      [`${at}.edits.0.end`]: [0, null, {}],
      [`${at}.edits.0.end.line`]: COUNTS,
      [`${at}.edits.0.end.character`]: COUNTS,
      [`${at}.edits.0.before`]: [...TEXTS, "a".repeat(20_001)],
      [`${at}.edits.0.after`]: [...TEXTS, "a".repeat(20_001)],
    };
    expect(acceptedBreaks(parseReply, good, wrong)).toStrictEqual([]);
  });

  it("refuses a missing or wrong field of a flag's evidence", () => {
    const at = "outcome.flags.0.evidence";
    const wrong = {
      [at]: set(NOT_OBJECTS),
      [`${at}.counts`]: [undefined, {}, "a", Array(6).fill(count)],
      [`${at}.counts.0`]: NOT_OBJECTS,
      [`${at}.counts.0.text`]: LONG_SHOWN,
      [`${at}.counts.0.docs`]: COUNTS,
    };
    const optional = [`${at}.counts.0`];
    expect(acceptedBreaks(parseReply, good, wrong, optional)).toStrictEqual([]);
    for (const subject of [VALUE_SUBJECT, TEMPLATE_SUBJECT]) {
      const flagged = withFlag({ evidence: { subject, counts: [] } });
      const parts = subjectBreaks(`${at}.subject`, subject);
      const found = acceptedBreaks(parseReply, flagged, parts);
      expect(found, subject.kind).toStrictEqual([]);
    }
  });

  it.each([
    ["that is empty", { end: flag.start }],
    ["that ends before it starts on its line", { end: place(1, 2) }],
    ["that ends on an earlier line", { end: place(0, 9) }],
  ])("refuses a flag %s", (_name, changed) => {
    refused(checkedPage([flag, { ...flag, ...changed }, flag]));
  });

  it("refuses a list with a gap", () => {
    const flags: unknown[] = [flag];
    flags[2] = flag;
    refused(checkedPage(flags));
  });

  it("takes an edit that adds or removes text, but not one that does nothing", () => {
    reads(withEdit({ end: edit.start, before: "" }));
    reads(withEdit({ after: "" }));
    refused(withEdit({ after: edit.before }));
    refused(withEdit({ before: "", after: "" }));
  });

  it("refuses an edit that ends before it starts", () => {
    refused(withEdit({ start: place(0, 5), end: place(0, 4) }));
    refused(withEdit({ start: place(2, 0), end: place(1, 9) }));
  });

  it("takes edits that touch, in page order", () => {
    const at = (from: number, to: number, line = 0) => ({
      ...edit,
      start: place(line, from),
      end: place(line, to),
    });
    reads(withFix({ edits: [at(0, 5), at(5, 9), at(0, 1, 1)] }));
    refused(withFix({ edits: [at(0, 5), at(4, 9)] }));
    refused(withFix({ edits: [at(5, 9), at(0, 5)] }));
    refused(withFix({ edits: [at(0, 1, 1), at(0, 5)] }));
  });

  it("takes up to 5,000 edits, with no gap", () => {
    const many = (length: number) =>
      Array.from({ length }, (_, line) => ({
        ...edit,
        start: place(line, 0),
        end: place(line, 5),
      }));
    reads(withFix({ edits: many(5_000) }));
    refused(withFix({ edits: many(5_001) }));
    const gap = many(1);
    gap[2] = { ...edit, start: place(9, 0), end: place(9, 5) };
    refused(withFix({ edits: gap }));
  });
  it("reads 50,000 flags in linear time", { timeout: 30_000 }, () => {
    const manyFlags = (size: number) =>
      checkedPage(
        Array.from({ length: size }, (_, line) =>
          makeFlag({
            level: "hint",
            start: place(line, 0),
            end: place(line, 1),
            fix: {
              kind: "edits",
              title: 'Tulis: change to "log in"',
              edits: [
                {
                  start: place(line, 0),
                  end: place(line, 1),
                  before: "a",
                  after: "b",
                },
              ],
              order: 2,
              check: "term.login.verb",
            },
          }),
        ),
      );
    expectLinearTime({
      prepare: (size) => {
        const message = manyFlags(size);
        return () => parseReply(message);
      },
      probe: { size: 5_000, limitMs: 250 },
      sizes: [10_000, 50_000],
      smallLimitMs: 300,
      largeLimitMs: 1_000,
      slack: 3,
      floorMs: 250,
    });
    expect(parseReply(manyFlags(50_000))).toStrictEqual(manyFlags(50_000));
  });
});

describe("parseReply for a page that was not checked", () => {
  const tooLarge = { kind: "too-large", size: 2, limit: 1 };
  const badMdx = { kind: "invalid-mdx", line: 1 };
  const settings = "/repo/.tulis/config.yaml";
  const outside = { kind: "not-in-docs-set", settings };
  const notChecked = (reason: unknown) =>
    checkReply({ kind: "not-checked", reason });

  it("accepts every reason, without extra keys", () => {
    for (const reason of [
      { kind: "not-markdown" },
      { kind: "not-in-docs-set", settings: undefined },
      outside,
      tooLarge,
      { kind: "non-english" },
      badMdx,
      { kind: "invalid-mdx", line: undefined },
      { kind: "too-deep" },
      { kind: "unreadable" },
      { kind: "time-limit" },
      { kind: "missing" },
      { kind: "link" },
      { kind: "outside-repo" },
      { kind: "bad-name" },
    ]) {
      const outcome = { kind: "not-checked", reason: { ...reason, more: 1 } };
      const padded = checkReply({ ...outcome, more: 1 });
      expect(parseReply(padded)).toStrictEqual(notChecked(reason));
    }
  });

  it("refuses a missing or wrong part of a reason", () => {
    const at = "outcome.reason";
    const kind = { [`${at}.kind`]: UNKNOWN };
    const size = {
      ...kind,
      [at]: [...NOT_OBJECTS, {}, { kind: "other" }],
      [`${at}.size`]: COUNTS,
      [`${at}.limit`]: COUNTS,
    };
    const line = { ...kind, [`${at}.line`]: [0, ...set(COUNTS)] };
    const file = {
      ...kind,
      [`${at}.settings`]: [
        1,
        "",
        ".tulis/config.yaml",
        "/repo/.tulis/variants.yaml",
        "/repo/config.yaml",
        "/etc/passwd",
      ],
    };
    for (const [reason, wrong] of [
      [tooLarge, size],
      [badMdx, line],
      [outside, file],
    ] as const) {
      const found = acceptedBreaks(parseReply, notChecked(reason), wrong);
      expect(found, reason.kind).toStrictEqual([]);
    }
  });

  it("refuses the outcome of the other kind of request", () => {
    const indexed = {
      kind: "indexed",
      docs: 1,
      conventions: 0,
      ms: 1,
      tooFewDocs: undefined,
      shallow: false,
    };
    expect(parseReply(checkReply(indexed))).toBeUndefined();
    const outcome = { kind: "not-checked", reason: { kind: "link" } };
    expect(parseReply(reply("index-reply", outcome))).toBeUndefined();
  });
});

describe("parseReply with examples", () => {
  const example = {
    file: "guides/a.md",
    blob: SHA1,
    line: 0,
    name: "a.md",
    folder: "",
    text: "Log in.",
  };
  const read = { kind: "read", text: "# A", ownCopy: "/docs/a.md" };
  const evidence = (examples: unknown) =>
    reply("evidence-reply", { kind: "found", examples });
  const exampleReply = (outcome: unknown) => reply("example-reply", outcome);

  it("accepts every outcome, at the limits too", () => {
    const longest = {
      file: LONGEST,
      blob: SHA256,
      line: Number.MAX_SAFE_INTEGER,
      name: SHOWN,
      folder: SHOWN,
      text: SHOWN,
    };
    for (const value of [
      evidence([]),
      evidence(Array(5).fill(longest)),
      exampleReply(read),
      // No limit on the text: the engine caps it.
      exampleReply({ ...read, text: "a".repeat(5_000_000) }),
      exampleReply({ ...read, text: "", ownCopy: undefined }),
      exampleReply({ ...read, ownCopy: LONGEST }),
      exampleReply({ kind: "unavailable" }),
    ]) {
      reads(value);
    }
  });

  it("drops extra keys", () => {
    const padded = evidence([{ ...example, more: 1 }]);
    padded.outcome = Object.assign({ more: 1 }, padded.outcome);
    expect(parseReply(padded)).toStrictEqual(evidence([example]));
    for (const outcome of [read, { kind: "unavailable" }]) {
      expect(parseReply(exampleReply({ ...outcome, more: 1 }))).toStrictEqual(
        exampleReply(outcome),
      );
    }
  });

  it("refuses a missing or wrong field of the examples", () => {
    const at = "outcome.examples";
    const wrong = {
      outcome: [...NOT_OBJECTS, {}, { kind: "unavailable" }, read],
      "outcome.kind": UNKNOWN,
      [at]: ["a", Array(6).fill(example), [example, {}]],
      [`${at}.1`]: NOT_OBJECTS,
      [`${at}.1.file`]: PATHS,
      [`${at}.1.blob`]: BLOBS,
      [`${at}.1.line`]: COUNTS,
      [`${at}.1.name`]: LONG_SHOWN,
      [`${at}.1.folder`]: LONG_SHOWN,
      [`${at}.1.text`]: LONG_SHOWN,
    };
    // The bad one comes second, so that every example has to be checked.
    const good = evidence([example, example]);
    const optional = [`${at}.1`];
    expect(acceptedBreaks(parseReply, good, wrong, optional)).toStrictEqual([]);
  });

  it("refuses a missing or wrong field of a doc that was read", () => {
    const wrong = {
      outcome: [...NOT_OBJECTS, {}, { kind: "found", examples: [] }],
      "outcome.kind": UNKNOWN,
      "outcome.text": TEXTS,
      "outcome.ownCopy": set(PATHS),
    };
    const good = exampleReply(read);
    expect(acceptedBreaks(parseReply, good, wrong)).toStrictEqual([]);
  });
});

describe("messages about team decisions", () => {
  const request = {
    kind: "dismiss",
    id: 1,
    folder: "/docs",
    check: "term.sign-in",
  };
  const answer = reply("dismiss-reply", { kind: "team-choice" });

  it("are read as requests and replies", () => {
    expect(parseRequest({ ...request, more: 1 })).toStrictEqual(request);
    expect(parseReply({ ...answer, more: 1 })).toStrictEqual(answer);
  });

  it("are refused when a part is wrong", () => {
    expect(parseRequest({ ...request, check: "term" })).toBeUndefined();
    expect(parseReply({ ...answer, outcome: {} })).toBeUndefined();
    expect(parseReply({ ...answer, id: -1 })).toBeUndefined();
  });
});

describe("the messages that count fixes", () => {
  const request = { kind: "count", id: 1, folder: "/docs" };
  const saved = (checks: unknown) => ({
    ...request,
    event: { kind: "saved", checks },
  });

  it("accepts a preview, a save and the reply, which has no outcome", () => {
    for (const value of [
      { ...request, event: { kind: "preview" } },
      saved(["term.a", "term.a", "heading.case.h1"]),
      saved([]),
      saved(new Array(MAX_COUNTED_CHECKS).fill("term.a")),
    ]) {
      expect(parseRequest(value)).toStrictEqual(value);
    }
    const counted = { kind: "count-reply", id: 2 };
    expect(parseReply({ ...counted, more: 1 })).toStrictEqual(counted);
  });

  it("refuses a missing or wrong field", () => {
    const wrong = {
      event: ["preview", null, {}],
      "event.kind": ["index", ...UNKNOWN],
      "event.checks": [
        "term.a",
        new Array(MAX_COUNTED_CHECKS + 1).fill("term.a"),
      ],
      "event.checks.1": ["words from a page", 1],
    };
    const good = saved(["term.a", "term.a"]);
    const optional = ["event.checks.1"];
    expect(acceptedBreaks(parseRequest, good, wrong, optional)).toStrictEqual(
      [],
    );
    const counted = { kind: "count-reply", id: 2 };
    const id = { id: COUNTS };
    expect(acceptedBreaks(parseReply, counted, id)).toStrictEqual([]);
  });
});

describe("parseReply for how far an indexing has got", () => {
  const progress = { kind: "index-progress", id: 1, done: 2, total: 5 };

  it("reads it, from none done to all", () => {
    for (const done of [0, 2, 5]) {
      const value = { ...progress, done };
      expect(parseReply({ ...value, more: 1 })).toStrictEqual(value);
    }
  });

  it("refuses a wrong field, or more done than there is", () => {
    const wrong = { id: COUNTS, done: [...COUNTS, 6], total: COUNTS };
    expect(acceptedBreaks(parseReply, progress, wrong)).toStrictEqual([]);
  });
});

describe("the messages about clearing a cache", () => {
  const request = { kind: "clear", id: 1, folder: "/docs" };
  const cleared = reply("clear-reply", { kind: "cleared", had: true });

  it("accepts the request and both answers", () => {
    expect(parseRequest(request)).toStrictEqual(request);
    reads(cleared);
    reads(reply("clear-reply", { kind: "cleared", had: false }));
  });

  it("refuses a missing or wrong answer", () => {
    const wrong = {
      outcome: [undefined, {}, { kind: "saved" }, { kind: "failed" }],
      "outcome.had": BOOLEANS,
    };
    expect(acceptedBreaks(parseReply, cleared, wrong)).toStrictEqual([]);
  });
});
