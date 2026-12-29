import { describe, expect, it } from "vitest";

import {
  MAX_COUNT_ROWS,
  MAX_EXAMPLE_LINES,
  MAX_PAIR_EXAMPLES,
  MAX_PANEL_FLAGS,
  MAX_PANEL_PAIRS,
  parseFromPanel,
  parseToPanel,
} from "./panel-messages.js";
import { acceptedBreaks } from "./test-support/refused-fields.js";

const longest = "a".repeat(1_000);
const long = `${longest}a`;
const times = <T>(count: number, item: T): T[] =>
  Array.from({ length: count }, () => item);

const row = { label: "You wrote", text: "login" };
const flag = { name: "Spelling", about: "Strong · line 8", rows: [row] };
const list = {
  kind: "flags",
  list: 1,
  page: "guide.md",
  summary: "1 flag",
  notes: ["one"],
  note: "Only the first are listed.",
  review: "Review all fixes (6)",
  flags: [flag],
  current: 0,
};
const example = { place: "a.md:2", folder: "docs", text: "Log in." };
const evidence = {
  apply: "Apply",
  dismiss: "Dismiss",
  choose: "Choose a term",
  counts: { heading: "Your docs", rows: [row] },
  examples: { heading: "Examples", note: "Finding...", lines: [example] },
};
const open = { kind: "evidence", list: 1, index: 0, evidence };
const pair = {
  words: "click, select",
  about: "3 sentences, 10 pages",
  example: ["Click Save.", "Select Save."],
};
const pairs = {
  set: 1,
  question: { heading: "Same meaning?", pair: 0 },
  heading: "Suggested word pairs",
  answers: { yes: "Yes", no: "No", later: "Not now" },
  pairs: [pair],
};
const sent = { kind: "pairs", pairs };
const message = { kind: "message", text: "Hello" };
const moved = { kind: "current", list: 0, current: 5_000 };
const answer = { kind: "answer", set: 2, pair: 499, answer: "yes" };
const opened = { kind: "open", list: 3, index: 2, example: 4 };

// The wrong values for a number, a text and the words on a button.
const NUMBERS = [-1, 1.5, NaN, 2 ** 53, "1", null];
const TEXTS = [1, null, long, ["a"]];
const WORDS = [...TEXTS, ""];

// Names every object has, which a check by table lookup would let through.
const UNKNOWN_KINDS = ["other", "constructor", "__proto__", "toString"];

describe("parseToPanel", () => {
  it("returns a fresh copy with only the known fields", () => {
    const more = { more: 1 };
    const extra = [
      {
        ...list,
        ...more,
        flags: [{ ...flag, ...more, rows: [{ ...row, ...more }] }],
      },
      {
        ...open,
        ...more,
        evidence: {
          ...evidence,
          ...more,
          counts: { ...evidence.counts, ...more },
          examples: {
            ...evidence.examples,
            ...more,
            lines: [{ ...example, ...more }],
          },
        },
      },
      {
        ...sent,
        ...more,
        pairs: {
          ...pairs,
          ...more,
          question: { ...pairs.question, ...more },
          answers: { ...pairs.answers, ...more },
          pairs: [{ ...pair, ...more }],
        },
      },
      { ...message, ...more },
      { ...moved, ...more },
    ];
    expect(extra.map(parseToPanel)).toStrictEqual([
      list,
      open,
      sent,
      message,
      moved,
    ]);
  });

  it("reads a missing optional field as undefined", () => {
    const bare = [
      {
        kind: "flags",
        list: 1,
        page: "guide.md",
        summary: "",
        notes: [],
        flags: [],
      },
      {
        ...open,
        evidence: {
          counts: evidence.counts,
          examples: { heading: "Examples", lines: [] },
        },
      },
      { ...sent, pairs: { ...pairs, question: { heading: "Same?" } } },
      { kind: "current", list: 2 },
    ];
    const none = undefined;
    expect(bare.map(parseToPanel)).toStrictEqual([
      { ...bare[0], note: none, review: none, current: none },
      {
        ...open,
        evidence: {
          apply: none,
          dismiss: none,
          choose: none,
          counts: evidence.counts,
          examples: { heading: "Examples", note: none, lines: [] },
        },
      },
      {
        ...sent,
        pairs: { ...pairs, question: { heading: "Same?", pair: none } },
      },
      { kind: "current", list: 2, current: none },
    ]);
  });

  it("accepts everything at its limit", () => {
    expect([
      MAX_COUNT_ROWS,
      MAX_EXAMPLE_LINES,
      MAX_PAIR_EXAMPLES,
      MAX_PANEL_PAIRS,
    ]).toEqual([5, 5, 2, 500]);
    const longRow = { label: longest, text: longest };
    const full = [
      {
        ...list,
        page: longest,
        summary: longest,
        notes: times(20, longest),
        note: longest,
        review: longest,
        flags: times(MAX_PANEL_FLAGS, {
          name: longest,
          about: longest,
          rows: times(4, longRow),
        }),
        current: MAX_PANEL_FLAGS - 1,
      },
      {
        ...open,
        evidence: {
          apply: longest,
          dismiss: longest,
          choose: longest,
          counts: { heading: longest, rows: times(5, longRow) },
          examples: {
            heading: longest,
            note: longest,
            lines: times(5, {
              place: longest,
              folder: longest,
              text: longest,
            }),
          },
        },
      },
      {
        ...sent,
        pairs: {
          set: 1,
          question: { heading: longest, pair: 499 },
          heading: longest,
          answers: { yes: longest, no: longest, later: longest },
          pairs: times(500, {
            words: longest,
            about: longest,
            example: [longest, longest],
          }),
        },
      },
      { kind: "message", text: longest },
    ];
    expect(full.map(parseToPanel)).toStrictEqual(full);
  });

  it("refuses a list of flags with a field missing or wrong", () => {
    const wrong = {
      list: NUMBERS,
      page: TEXTS,
      summary: TEXTS,
      notes: ["one", ["one", 1], [long], times(21, "a")],
      note: TEXTS,
      review: WORDS,
      current: [1, ...NUMBERS],
      flags: [
        { length: 0 },
        times(MAX_PANEL_FLAGS + 1, flag),
        new Array(1),
        [flag, null],
      ],
      "flags.0.name": TEXTS,
      "flags.0.about": TEXTS,
      "flags.0.rows": ["row", [], times(5, row), [row, null]],
      "flags.0.rows.0.label": TEXTS,
      "flags.0.rows.0.text": TEXTS,
    };
    expect(
      acceptedBreaks(parseToPanel, list, wrong, ["note", "review", "current"]),
    ).toEqual([]);
  });

  it("refuses an open flag's details with a field missing or wrong", () => {
    const wrong = {
      list: NUMBERS,
      index: NUMBERS,
      evidence: [null],
      "evidence.apply": WORDS,
      "evidence.dismiss": WORDS,
      "evidence.choose": WORDS,
      "evidence.counts": [null],
      "evidence.counts.heading": TEXTS,
      "evidence.counts.rows": [times(6, row), [row, null]],
      "evidence.examples": [null],
      "evidence.examples.heading": TEXTS,
      "evidence.examples.note": TEXTS,
      "evidence.examples.lines": [
        times(6, example),
        new Array(1),
        [example, null],
      ],
      "evidence.examples.lines.0.place": TEXTS,
      "evidence.examples.lines.0.folder": TEXTS,
      "evidence.examples.lines.0.text": TEXTS,
    };
    expect(
      acceptedBreaks(parseToPanel, open, wrong, [
        "evidence.apply",
        "evidence.dismiss",
        "evidence.choose",
        "evidence.examples.note",
      ]),
    ).toEqual([]);
  });

  it("refuses word pairs with a field missing or wrong", () => {
    const wrong = {
      pairs: [null],
      "pairs.set": NUMBERS,
      "pairs.question": [null],
      "pairs.question.heading": TEXTS,
      "pairs.question.pair": [1, ...NUMBERS],
      "pairs.heading": TEXTS,
      "pairs.answers": [null],
      "pairs.answers.yes": WORDS,
      "pairs.answers.no": WORDS,
      "pairs.answers.later": WORDS,
      "pairs.pairs": [{}, times(501, pair), [pair, null]],
      "pairs.pairs.0.words": TEXTS,
      "pairs.pairs.0.about": TEXTS,
      "pairs.pairs.0.example": [["a", "b", "c"], [long], [1]],
    };
    expect(
      acceptedBreaks(parseToPanel, sent, wrong, ["pairs.question.pair"]),
    ).toEqual([]);
  });

  it("refuses a short message or a cursor move with a wrong field", () => {
    expect(acceptedBreaks(parseToPanel, message, { text: TEXTS })).toEqual([]);
    const wrong = { list: NUMBERS, current: NUMBERS };
    expect(acceptedBreaks(parseToPanel, moved, wrong, ["current"])).toEqual([]);
  });

  it("refuses what is not a message, and a kind it does not know", () => {
    const bad = [
      null,
      "flags",
      { list: 1 },
      ...UNKNOWN_KINDS.map((kind) => ({ kind, list: 1 })),
    ];
    expect(bad.filter((value) => parseToPanel(value) !== undefined)).toEqual(
      [],
    );
  });
});

describe("parseFromPanel", () => {
  it("returns a fresh copy with only the known fields", () => {
    const known = [
      { kind: "ready" },
      { kind: "go", list: 3, index: 0 },
      { kind: "apply", list: 3, index: 2 },
      { kind: "dismiss", list: 3, index: 2 },
      { kind: "choose", list: 3, index: 2 },
      { kind: "review", list: 3 },
      opened,
      { ...opened, example: 0 },
      answer,
      { ...answer, answer: "no" },
      { ...answer, answer: "later" },
    ];
    const extra = known.map((value) => ({ ...value, more: 1 }));
    expect(extra.map(parseFromPanel)).toStrictEqual(known);
  });

  it("refuses a message with a field missing or wrong", () => {
    const wrong = { list: NUMBERS, index: NUMBERS, example: [5, ...NUMBERS] };
    expect(acceptedBreaks(parseFromPanel, opened, wrong)).toEqual([]);
    expect(
      acceptedBreaks(parseFromPanel, answer, {
        set: NUMBERS,
        pair: [500, ...NUMBERS],
        answer: ["maybe", "toString"],
      }),
    ).toEqual([]);
    expect(
      acceptedBreaks(
        parseFromPanel,
        { kind: "review", list: 3 },
        { list: NUMBERS },
      ),
    ).toEqual([]);
  });

  it("refuses what is not a message, and a kind it does not know", () => {
    const bad = [
      null,
      "ready",
      {},
      ...UNKNOWN_KINDS.map((kind) => ({
        kind,
        list: 1,
        index: 0,
        example: 0,
      })),
    ];
    expect(bad.filter((value) => parseFromPanel(value) !== undefined)).toEqual(
      [],
    );
  });
});
