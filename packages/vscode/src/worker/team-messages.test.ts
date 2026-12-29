import { describe, expect, it } from "vitest";
import { acceptedBreaks } from "../panel/test-support/refused-fields.js";
import {
  isCheck,
  MAX_PAIRS,
  MAX_SWITCHED_OFF,
  parsePair,
  parseTeamReply,
  parseTeamRequest,
} from "./team-messages.js";

const LONGEST_PATH = "a".repeat(32_768);
const NUL = String.fromCodePoint(0);
const SHOWN = "s".repeat(1_000);
const LONGEST_ID = "a".repeat(64);
const LONGEST_CHECK = `${"a".repeat(63)}.${"b".repeat(64)}`;

function without(value: object, key: string): object {
  return Object.fromEntries(
    Object.entries(value).filter(([name]) => name !== key),
  );
}

/** The values a field may not have, for a field that may be undefined. */
function set(values: readonly unknown[]): unknown[] {
  return values.filter((value) => value !== undefined);
}

function many<T>(count: number, item: T): T[] {
  return Array.from({ length: count }, () => item);
}

const NOT_OBJECTS = [undefined, null, 1, "text", true, []];
const UNKNOWN = ["other", "constructor", "__proto__", "toString", 1];
const PATHS = ["", `a${NUL}b`, `${LONGEST_PATH}a`, 1, null, ["a"], undefined];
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
const IDS = [
  "",
  `${LONGEST_ID}a`,
  "Click",
  "A",
  "a_b",
  "a b",
  "a.b",
  "-a",
  "a-",
  "a--b",
  "../a",
  `a${NUL}`,
  1,
  null,
  ["a"],
  undefined,
];
const TWOS = [
  undefined,
  null,
  "ab",
  { 0: "a", 1: "b", length: 2 },
  [],
  ["a"],
  ["a", "b", "c"],
  ["a", ""],
  ["", "b"],
  ["a", `${SHOWN}s`],
  [`${SHOWN}s`, "b"],
  ["a", 1],
  [null, "b"],
  new Array<string>(2),
];
const CHECKS = [
  "",
  "term",
  "a.b.c.d.e",
  `${LONGEST_CHECK}b`,
  "Term.a",
  "term.A",
  "term..a",
  "term.a.",
  ".term.a",
  "term.a b",
  "term.a_b",
  "term.-a",
  "term.a--b",
  "term.a\n",
  `term.a${NUL}`,
  1,
  null,
  ["term.a"],
  undefined,
];
/** Text that may not be a word: it is shown, and can't be empty. */
const WORDS = ["", `${SHOWN}s`, 1, null, undefined];
const BRANCHES = [1, "", "a b", "[x](command:y)", "a".repeat(256), undefined];

const dismiss = {
  kind: "dismiss",
  id: 1,
  folder: "/docs",
  check: "term.sign-in",
};
const pairs = {
  kind: "pairs",
  id: 2,
  folder: "/docs",
  page: { file: "/docs/a.md", text: "Click Save." },
};
const answer = {
  kind: "answer",
  id: 3,
  folder: "/docs",
  pair: "click-select",
  words: ["click", "select"],
  answer: "yes",
};
const terms = { kind: "terms", id: 4, folder: "/docs", group: "log-in" };
const chooseTerm = {
  kind: "choose-term",
  id: 5,
  folder: "/docs",
  group: "a",
  word: "b",
};
const branches = { kind: "branches", id: 7, folder: "/docs" };
const chooseBranch = {
  kind: "choose-branch",
  id: 6,
  folder: "/docs",
  branch: "main",
};

describe("isCheck", () => {
  it("takes 2 to 4 parts, up to 128 characters", () => {
    expect(LONGEST_CHECK).toHaveLength(128);
    for (const value of ["term.sign-in", "a.b", "a1.b-2.c.d", LONGEST_CHECK]) {
      expect(isCheck(value)).toBe(true);
    }
    for (const value of CHECKS) expect(isCheck(value)).toBe(false);
  });
});

describe("parseTeamRequest", () => {
  it("accepts each request, at the limits too, as a fresh object", () => {
    const top = { id: Number.MAX_SAFE_INTEGER, folder: LONGEST_PATH };
    for (const value of [
      dismiss,
      { ...dismiss, ...top, check: LONGEST_CHECK },
      pairs,
      { ...pairs, ...top, page: { file: LONGEST_PATH, text: "" } },
      // No limit on the text: the engine answers for a page that is too big.
      { ...pairs, page: { file: "a", text: "a".repeat(5_000_000) } },
      { ...pairs, page: undefined },
      answer,
      { ...answer, ...top, pair: LONGEST_ID, words: [SHOWN, SHOWN] },
      { ...answer, id: 0, answer: "no" },
      branches,
      chooseBranch,
      terms,
      { ...terms, group: undefined },
      chooseTerm,
      { ...chooseTerm, word: undefined },
    ]) {
      const padded = { ...value, more: 1 };
      const parsed = parseTeamRequest(padded);
      expect(parsed).toStrictEqual(value);
      expect(parsed).not.toBe(padded);
    }
    const padded = { ...pairs, page: { ...pairs.page, more: 1 } };
    expect(parseTeamRequest(padded)).toStrictEqual(pairs);
    const page = parseTeamRequest(pairs);
    expect(page?.kind === "pairs" && page.page).not.toBe(pairs.page);
    const words = parseTeamRequest(answer);
    expect(words?.kind === "answer" && words.words).not.toBe(answer.words);
    expect(parseTeamRequest(without(pairs, "page"))).toStrictEqual({
      ...pairs,
      page: undefined,
    });
  });

  it("checks the kind, id and folder of every request", () => {
    const wrong = {
      kind: ["index", "dismiss-reply", "", ...UNKNOWN],
      id: COUNTS,
      folder: PATHS,
    };
    for (const good of [
      dismiss,
      pairs,
      answer,
      terms,
      chooseTerm,
      chooseBranch,
      branches,
    ]) {
      const found = acceptedBreaks(wholeRequest, good, wrong);
      expect(found, good.kind).toStrictEqual([]);
    }
  });

  it("refuses a missing or wrong check of a dismissal", () => {
    const wrong = { check: CHECKS };
    expect(acceptedBreaks(wholeRequest, dismiss, wrong)).toStrictEqual([]);
  });

  it("refuses a wrong page of word pairs", () => {
    const wrong = {
      page: [null, 1, "text", [], {}],
      "page.file": PATHS,
      "page.text": [1, null, undefined],
    };
    const found = acceptedBreaks(wholeRequest, pairs, wrong, ["page"]);
    expect(found).toStrictEqual([]);
  });

  it("refuses a missing or wrong field of an answer", () => {
    const wrong = {
      pair: IDS,
      words: TWOS,
      answer: ["Yes", "not-now", "", true, undefined],
    };
    expect(acceptedBreaks(wholeRequest, answer, wrong)).toStrictEqual([]);
  });

  it("refuses a wrong group, word or branch", () => {
    const asked = { group: set(IDS) };
    const found = acceptedBreaks(wholeRequest, terms, asked, ["group"]);
    expect(found).toStrictEqual([]);
    const chosen = { group: IDS, word: set(WORDS) };
    expect(
      acceptedBreaks(wholeRequest, chooseTerm, chosen, ["word"]),
    ).toStrictEqual([]);
    const branch = { branch: BRANCHES };
    expect(acceptedBreaks(wholeRequest, chooseBranch, branch)).toStrictEqual(
      [],
    );
  });
});

function wholeRequest(value: unknown): unknown {
  return typeof value === "object" && value !== null
    ? parseTeamRequest(value)
    : undefined;
}

const failed = { kind: "failed", problem: "other", errorName: "TypeError" };
const REPLIES = [
  "dismiss-reply",
  "pairs-reply",
  "answer-reply",
  "branches-reply",
  "choose-branch-reply",
  "terms-reply",
  "choose-term-reply",
];

/** Every wrong part of a failed outcome, for each kind of reply. */
const FAILURE = {
  kind: [],
  problem: ["new", "constructor", "__proto__", "toString", 1],
  errorName: [
    "",
    "a".repeat(65),
    "Type Error",
    "Error: secret",
    "Error\n",
    "text from a repo",
    1,
    null,
  ],
};

/** A reply of this kind, ready for its outcome. */
const read = (kind: string) => (outcome: unknown) =>
  parseTeamReply(kind, 4, outcome);

function accepted(kind: string, outcome: unknown): void {
  expect(read(kind)(outcome)).toStrictEqual({ kind, id: 4, outcome });
}

function refusedReply(kind: string, outcome: unknown): void {
  expect(read(kind)(outcome)).toBeUndefined();
}

describe("parseTeamReply", () => {
  it("refuses another kind of reply", () => {
    for (const kind of ["index-reply", "dismiss", "", undefined, 1]) {
      expect(parseTeamReply(kind, 4, { kind: "refused" })).toBeUndefined();
    }
  });

  it.each(REPLIES)("reads and checks the outcome of a %s", (kind) => {
    for (const outcome of [...NOT_OBJECTS, {}]) refusedReply(kind, outcome);
    for (const name of [...UNKNOWN, "failed"]) {
      refusedReply(kind, { kind: name });
    }
    accepted(kind, failed);
    const good = { ...failed, errorName: undefined };
    expect(acceptedBreaks(read(kind), good, FAILURE)).toStrictEqual([]);
  });

  it("accepts every other outcome, without extra keys", () => {
    const most = Number.MAX_SAFE_INTEGER;
    for (const [kind, outcome] of [
      ["dismiss-reply", { kind: "saved", total: 0, hiddenFrom: most }],
      ["dismiss-reply", { kind: "saved", total: most, hiddenFrom: 0 }],
      ["dismiss-reply", { kind: "team-choice" }],
      ["dismiss-reply", { kind: "no-writer-name" }],
      ["dismiss-reply", { kind: "refused" }],
      ["answer-reply", { kind: "gone" }],
      ["answer-reply", { kind: "id-taken" }],
      ["answer-reply", { kind: "refused" }],
      ["branches-reply", { kind: "branches", names: [] }],
      ["branches-reply", { kind: "branches", names: many(1_000, "a") }],
      ["choose-branch-reply", { kind: "saved" }],
      ["choose-branch-reply", { kind: "refused" }],
      ["choose-term-reply", { kind: "saved" }],
      ["choose-term-reply", { kind: "unchanged" }],
      ["choose-term-reply", { kind: "refused" }],
    ] as const) {
      expect(read(kind)({ ...outcome, more: 1 })).toStrictEqual({
        kind,
        id: 4,
        outcome,
      });
    }
  });

  it("refuses the outcome of another kind of reply", () => {
    refusedReply("branches-reply", { kind: "saved" });
    refusedReply("choose-branch-reply", { kind: "gone" });
    refusedReply("choose-term-reply", { kind: "gone" });
  });

  it("refuses a missing or wrong count of a dismissal", () => {
    const saved = { kind: "saved", total: 5, hiddenFrom: 5 };
    accepted("dismiss-reply", saved);
    const wrong = { kind: [], total: COUNTS, hiddenFrom: COUNTS };
    expect(acceptedBreaks(read("dismiss-reply"), saved, wrong)).toStrictEqual(
      [],
    );
  });

  it("refuses a missing or wrong list of branches", () => {
    const good = { kind: "branches", names: ["main"] };
    const wrong = {
      kind: [],
      names: ["main", many(1_001, "a"), new Array<string>(1)],
      "names.0": BRANCHES,
    };
    const found = acceptedBreaks(read("branches-reply"), good, wrong, [
      "names.0",
    ]);
    expect(found).toStrictEqual([]);
  });
});

const pair = {
  id: "click-select",
  words: ["click", "select"],
  sentences: { count: 4, docs: 3, example: ["Click Save.", "Select Save."] },
  edits: 2,
};
const bare = { ...pair, sentences: undefined, edits: undefined };
const fullest = {
  id: LONGEST_ID,
  words: [SHOWN, SHOWN],
  sentences: {
    count: Number.MAX_SAFE_INTEGER,
    docs: 0,
    example: [SHOWN, SHOWN],
  },
  edits: Number.MAX_SAFE_INTEGER,
};

describe("parsePair", () => {
  const withoutExample = {
    ...pair,
    sentences: { ...pair.sentences, example: undefined },
  };

  it("accepts a pair, with and without its parts, at the limits too", () => {
    for (const value of [
      pair,
      bare,
      fullest,
      { ...pair, edits: 0 },
      withoutExample,
    ]) {
      expect(parsePair(value)).toStrictEqual(value);
    }
    expect(
      parsePair(without(without(pair, "sentences"), "edits")),
    ).toStrictEqual(bare);
    expect(
      parsePair({ ...pair, sentences: without(pair.sentences, "example") }),
    ).toStrictEqual(withoutExample);
  });

  it("builds fresh copies without extra keys", () => {
    const sentences = { ...pair.sentences, more: 1 };
    const parsed = parsePair({ ...pair, sentences, more: 1 });
    expect(parsed).toStrictEqual(pair);
    expect(parsed?.words).not.toBe(pair.words);
    expect(parsed?.sentences).not.toBe(pair.sentences);
    expect(parsed?.sentences?.example).not.toBe(pair.sentences.example);
  });

  it("refuses a missing or wrong field", () => {
    for (const value of NOT_OBJECTS) expect(parsePair(value)).toBeUndefined();
    const wrong = {
      id: IDS,
      words: TWOS,
      sentences: [null, 1, "text", [], {}],
      "sentences.count": COUNTS,
      "sentences.docs": COUNTS,
      "sentences.example": set(TWOS),
      edits: set(COUNTS),
    };
    const optional = ["sentences", "sentences.example", "edits"];
    expect(acceptedBreaks(parsePair, pair, wrong, optional)).toStrictEqual([]);
  });
});

describe("parseTeamReply for word pairs", () => {
  const found = (list: unknown, onPage: unknown) => ({
    kind: "found",
    pairs: list,
    onPage,
  });
  const three = [pair, bare, pair];
  const most = many(MAX_PAIRS, bare);

  it("accepts none, some, and the most there can be", () => {
    expect(MAX_PAIRS).toBe(500);
    accepted("pairs-reply", found([], []));
    accepted("pairs-reply", found(three, []));
    accepted("pairs-reply", found(three, [0, 1, 2]));
    const places = most.map((_pair, place) => place);
    accepted("pairs-reply", found(most, places));
  });

  it("builds fresh copies without extra keys", () => {
    const list = [{ ...pair, more: 1 }];
    const onPage = [0];
    const parsed = read("pairs-reply")({ ...found(list, onPage), more: 1 });
    expect(parsed?.outcome).toStrictEqual(found([pair], [0]));
    if (parsed?.kind !== "pairs-reply" || parsed.outcome.kind !== "found") {
      throw new Error("Not the pairs that were found.");
    }
    expect(parsed.outcome.pairs).not.toBe(list);
    expect(parsed.outcome.onPage).not.toBe(onPage);
  });

  it("refuses a bad list, or a place outside it or out of order", () => {
    accepted("pairs-reply", found(three, [0, 2]));
    // With no places, nothing but the list itself can refuse these.
    for (const list of [
      [...most, bare],
      new Array<unknown>(1),
      [pair, { ...pair, id: "A" }],
    ]) {
      refusedReply("pairs-reply", found(list, []));
    }
    const good = found(three, [0]);
    const wrong = {
      kind: [],
      pairs: [[...most, bare], "text", { length: 0 }, undefined],
      "pairs.1": [{ ...pair, id: "A" }],
      onPage: [
        [3],
        [0, 3],
        [-1],
        [0.5],
        ["0"],
        [1, 0],
        [1, 1],
        [0, 1, 2, 2],
        new Array<number>(1),
        "0",
        null,
        undefined,
      ],
    };
    const changed = acceptedBreaks(read("pairs-reply"), good, wrong, [
      "pairs.1",
    ]);
    expect(changed).toStrictEqual([]);
    refusedReply("pairs-reply", found([], [0]));
  });
});

describe("parseTeamReply for an answer", () => {
  const group = { id: "log-in", words: ["log in", "sign in"] };
  const fullGroup = { id: LONGEST_ID, words: many(40, SHOWN) };
  const saved = (switchedOff: unknown) => ({ kind: "saved", switchedOff });

  it("accepts the groups it switches off, at the limits too", () => {
    expect(MAX_SWITCHED_OFF).toBe(20);
    accepted("answer-reply", saved([]));
    accepted("answer-reply", saved([group, { id: "a", words: [] }]));
    accepted("answer-reply", saved(many(MAX_SWITCHED_OFF, fullGroup)));
  });

  it("builds fresh copies without extra keys", () => {
    const list = [{ ...group, more: 1 }];
    const parsed = read("answer-reply")({ ...saved(list), more: 1 });
    expect(parsed?.outcome).toStrictEqual(saved([group]));
    if (parsed?.kind !== "answer-reply" || parsed.outcome.kind !== "saved") {
      throw new Error("Not a saved answer.");
    }
    expect(parsed.outcome.switchedOff).not.toBe(list);
    expect(parsed.outcome.switchedOff[0]?.words).not.toBe(group.words);
  });

  it("refuses a missing or long list, or a wrong group", () => {
    const good = saved([group, group]);
    const wrong = {
      switchedOff: [
        undefined,
        "text",
        many(MAX_SWITCHED_OFF + 1, group),
        new Array<unknown>(1),
      ],
      "switchedOff.1": NOT_OBJECTS,
      "switchedOff.1.id": IDS,
      "switchedOff.1.words": ["log in", many(41, "a"), undefined],
      "switchedOff.1.words.1": [`${SHOWN}s`, 1],
    };
    const optional = ["switchedOff.1", "switchedOff.1.words.1"];
    const found = acceptedBreaks(read("answer-reply"), good, wrong, optional);
    expect(found).toStrictEqual([]);
  });
});

describe("parseTeamReply for terms", () => {
  const word = { word: "a", docs: 0 };
  const group = { id: "a", words: [word], chosen: "a" };
  const groups = (value: unknown) => ({ kind: "terms", groups: value });

  it("accepts none, the most there can be, and no choice", () => {
    accepted("terms-reply", groups([]));
    accepted("terms-reply", groups(many(1_000, group)));
    accepted("terms-reply", groups([{ ...group, chosen: undefined }]));
  });

  it("refuses a missing or wrong field of a group", () => {
    const good = groups([group]);
    const wrong = {
      groups: ["a", many(1_001, group), undefined],
      "groups.0": NOT_OBJECTS,
      "groups.0.id": IDS,
      "groups.0.words": ["a", many(41, word), undefined],
      "groups.0.words.0": NOT_OBJECTS,
      "groups.0.words.0.word": WORDS,
      "groups.0.words.0.docs": COUNTS,
      "groups.0.chosen": set(WORDS),
    };
    const optional = ["groups.0", "groups.0.words.0", "groups.0.chosen"];
    const found = acceptedBreaks(read("terms-reply"), good, wrong, optional);
    expect(found).toStrictEqual([]);
  });
});
