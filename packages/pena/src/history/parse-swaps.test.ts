import { describe, expect, it } from "vitest";
import { acceptedBreaks } from "../test-support/refused-fields.js";
import { MAX_CANDIDATE_PAIRS, MAX_SWAP_EXAMPLES } from "./history-model.js";
import { parseSwapEvidence, parseSwapResult } from "./parse-swaps.js";

const A = "aa".repeat(20);

function place(): Record<string, unknown> {
  return { commit: A, path: "docs/a.md", line: 3 };
}

function direction(): Record<string, unknown> {
  return { from: "login", to: "log in", swaps: 2, commits: 1, newestTime: 100 };
}

function evidence(): Record<string, unknown> {
  return { directions: [direction()], commits: 1, examples: [place()] };
}

function group(id = "login"): Record<string, unknown> {
  return { groupId: id, ...evidence() };
}

function candidate(a = "alpha", b = "beta"): Record<string, unknown> {
  return { words: [a, b], ...evidence() };
}

function result(): Record<string, unknown> {
  return {
    groups: [group()],
    candidates: [candidate()],
    pairsOverLimit: 4,
    inCode: 2,
    inMarkup: 3,
  };
}

/** A valid result with one part changed. */
function withChange(change: Record<string, unknown>): unknown {
  return { ...result(), ...change };
}

describe("parseSwapResult", () => {
  it("round-trips a valid result through JSON", () => {
    const value = result();
    expect(parseSwapResult(JSON.parse(JSON.stringify(value)))).toEqual(value);
  });

  it("accepts an empty result and empty examples", () => {
    const empty = {
      groups: [],
      candidates: [],
      pairsOverLimit: 0,
      inCode: 0,
      inMarkup: 0,
    };
    expect(parseSwapResult(empty)).toEqual(empty);
    expect(
      parseSwapResult(withChange({ groups: [{ ...group(), examples: [] }] })),
    ).toBeDefined();
  });

  it("builds a new object and keeps the order as stored", () => {
    const value = withChange({
      // Two pairs may share their first word.
      candidates: [
        candidate("b", "c"),
        candidate("a", "b"),
        candidate("a", "c"),
      ],
    }) as { candidates: unknown };
    const parsed = parseSwapResult(value);
    expect(parsed).not.toBe(value);
    expect(parsed?.candidates).not.toBe(value.candidates);
    expect(parsed?.candidates.map((pair) => pair.words[0])).toEqual([
      "b",
      "a",
      "a",
    ]);
  });

  it("accepts the limits", () => {
    const max = "x".repeat(200);
    const edge = {
      groups: [{ ...group("g".repeat(64)) }],
      candidates: [
        {
          words: ["a".repeat(200), "b".repeat(200)],
          directions: [{ ...direction(), from: max, to: "y" }],
          commits: 1,
          examples: Array.from({ length: MAX_SWAP_EXAMPLES }, place),
        },
      ],
      pairsOverLimit: Number.MAX_SAFE_INTEGER,
      inCode: Number.MAX_SAFE_INTEGER,
      inMarkup: Number.MAX_SAFE_INTEGER,
    };
    expect(parseSwapResult(edge)).toEqual(edge);
  });

  it("accepts the longest and the smallest values in a group", () => {
    const edge = withChange({
      groups: [
        {
          groupId: "g",
          directions: Array.from({ length: 1000 }, () => ({
            from: "x",
            to: "y".repeat(200),
            swaps: 1,
            commits: 1,
            newestTime: 0,
          })),
          commits: 5000,
          examples: [
            { commit: "ab".repeat(32), path: "p".repeat(4096), line: 1 },
          ],
        },
      ],
    });
    expect(parseSwapResult(edge)).toEqual(edge);
  });

  it("compares ids and words exactly, by character code", () => {
    const value = withChange({
      groups: [group("a"), group("A")],
      // The last two are the same letters, split in another place.
      candidates: [
        candidate("B", "a"),
        candidate("a", "bc"),
        candidate("ab", "c"),
      ],
    });
    expect(parseSwapResult(value)).toEqual(value);
  });

  /** Wrong values for a whole number no lower than `least`. */
  const badCount = (least: number): unknown[] => [
    ...[least - 1, least + 0.5, 2 ** 53, Number.NaN],
    ...["1", null],
  ];

  /** Wrong values for text of 1 to `longest` characters. */
  const badText = (longest: number): unknown[] => [
    ...["", "x".repeat(longest + 1)],
    ...[5, null],
  ];

  const direction0 = "groups.0.directions.0";
  const place0 = "groups.0.examples.0";

  it("refuses every field that is missing or wrong", () => {
    // A missing inMarkup is what a result stored before markup was left out has.
    // A list with one item fewer is still right.
    const items = ["groups.0", place0, "candidates.0"];
    const wrong = {
      groups: [{}, [null], [group(), group("b"), group()]],
      "groups.0": [null, { ...group(), extra: 1 }],
      "groups.0.groupId": badText(64),
      "groups.0.commits": badCount(1),
      "groups.0.directions": [[], "x", Array.from({ length: 1001 }, direction)],
      [direction0]: [null, { ...direction(), extra: 1 }],
      [`${direction0}.from`]: badText(200),
      [`${direction0}.to`]: [...badText(200), "login"],
      [`${direction0}.swaps`]: badCount(1),
      // 3 commits is more than the 2 swaps.
      [`${direction0}.commits`]: [...badCount(1), 3],
      [`${direction0}.newestTime`]: badCount(0),
      "groups.0.examples": [
        undefined,
        "x",
        Array.from({ length: MAX_SWAP_EXAMPLES + 1 }, place),
      ],
      [place0]: [null, { ...place(), extra: 1 }],
      [`${place0}.commit`]: ["abc", "AA".repeat(20), `${A}a`, "--all", 5, [A]],
      [`${place0}.path`]: badText(4096),
      [`${place0}.line`]: badCount(1),
      candidates: [{}, [null], [candidate(), candidate("b", "c"), candidate()]],
      "candidates.0": [null, { ...candidate(), extra: 1 }],
      "candidates.0.commits": [0],
      "candidates.0.words": [
        "ab",
        ["a"],
        ["a", "b", "c"],
        ["beta", "alpha"],
        ["a", "a"],
      ],
      // Each NUL keeps the two words in order, so only the NUL is wrong.
      "candidates.0.words.0": [...badText(200), "a\u0000"],
      "candidates.0.words.1": [...badText(200), "b\u0000c"],
      pairsOverLimit: badCount(0),
      inCode: badCount(0),
      inMarkup: badCount(0),
    };
    expect(acceptedBreaks(parseSwapResult, result(), wrong, items)).toEqual([]);
  });

  it("gives undefined for another shape", () => {
    for (const value of [null, [], "x", 5, withChange({ extra: 1 })]) {
      expect(parseSwapResult(value), JSON.stringify(value)).toBeUndefined();
    }
  });

  it("gives undefined for a __proto__ key in a group or candidate", () => {
    const proto = JSON.parse('{"__proto__":{"x":1}}') as Record<
      string,
      unknown
    >;
    expect(
      parseSwapResult(withChange({ groups: [{ ...group(), ...proto }] })),
    ).toBeUndefined();
    const text = JSON.stringify(result()).replace(
      '"words":',
      '"__proto__":{"x":1},"words":',
    );
    expect(parseSwapResult(JSON.parse(text))).toBeUndefined();
  });

  it("limits the groups and candidates by count", () => {
    const groups = (n: number): unknown[] =>
      Array.from({ length: n }, (_, i) => group(`g${String(i)}`));
    expect(
      parseSwapResult(withChange({ groups: groups(10_000) })),
    ).toBeDefined();
    expect(
      parseSwapResult(withChange({ groups: groups(10_001) })),
    ).toBeUndefined();
    const pairs = (n: number): unknown[] =>
      Array.from({ length: n }, (_, i) =>
        candidate(`a${String(i)}`, `b${String(i)}`),
      );
    expect(
      parseSwapResult(withChange({ candidates: pairs(MAX_CANDIDATE_PAIRS) })),
    ).toBeDefined();
    expect(
      parseSwapResult(
        withChange({ candidates: pairs(MAX_CANDIDATE_PAIRS + 1) }),
      ),
    ).toBeUndefined();
  });
});

describe("parseSwapEvidence", () => {
  it("reads exactly the evidence keys", () => {
    const value = evidence();
    expect(parseSwapEvidence(JSON.parse(JSON.stringify(value)))).toEqual(value);
  });

  it("refuses another shape and missing or wrong fields", () => {
    for (const value of [null, [], "x", { ...evidence(), words: ["a", "b"] }]) {
      expect(parseSwapEvidence(value), JSON.stringify(value)).toBeUndefined();
    }
    expect(
      acceptedBreaks(parseSwapEvidence, evidence(), {
        directions: [[]],
        commits: [0],
        examples: ["x"],
        "examples.0.commit": ["--all"],
      }),
    ).toEqual([]);
  });
});
