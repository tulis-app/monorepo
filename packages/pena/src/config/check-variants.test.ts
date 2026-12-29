import { describe, expect, it } from "vitest";
import { checkVariants, rejectedKey } from "./check-variants.js";
import type { VariantsCheckResult } from "./check-variants.js";
import { MAX_ISSUES } from "./issue-collector.js";
import type { ConfigPath } from "./config-types.js";
import { EMPTY_TEAM_VARIANTS } from "./variants-types.js";

const VERSION_WARNING =
  "No version line, so the file is read as version 1. Add `version: 1` at the top.";
const WORD_TEXT =
  "must be a word or phrase of 1 to 100 characters, without control or text-direction characters.";

function run(
  value: unknown,
  lines: Readonly<Record<string, number>> = {},
): VariantsCheckResult {
  const lineOf = (path: ConfigPath): number | undefined =>
    Object.hasOwn(lines, path.join(".")) ? lines[path.join(".")] : undefined;
  return checkVariants(value, lineOf);
}

function runWith(extra: Record<string, unknown>): VariantsCheckResult {
  return run({ version: 1, ...extra });
}

function groups(...entries: unknown[]): VariantsCheckResult {
  return runWith({ groups: entries });
}

/** The path lineOf is asked about for a key: "a.b[2]" is "a.b.1". */
function pathOf(key: string): string {
  return key.replace(/\[(\d+)\]/g, (_, n) => `.${String(Number(n) - 1)}`);
}

/** Expects `extra` to give this one error, with its line, and to add nothing. */
function refused(
  extra: Record<string, unknown>,
  key: string,
  message: string,
): void {
  const result = run({ version: 1, ...extra }, { [pathOf(key)]: 7 });
  expect(
    { errors: result.errors, warnings: result.warnings },
    JSON.stringify(extra),
  ).toEqual({ errors: [{ key, line: 7, message }], warnings: [] });
  expect(result.variants, JSON.stringify(extra)).toEqual(EMPTY_TEAM_VARIANTS);
}

/** As `refused` for each group entry. `key` and `message` start at "groups[1]". */
function refusedGroups(
  entries: readonly unknown[],
  key: string,
  message: string,
): void {
  for (const entry of entries) {
    refused({ groups: [entry] }, `groups[1]${key}`, `groups[1]${message}`);
  }
}

const SIGN_IN = {
  id: "sign-in",
  kind: "synonym",
  variants: ["log in", "sign in"],
};
const AB = { id: "a", kind: "synonym", variants: ["a", "b"] };
const FORM = { id: "a", kind: "verb-noun", noun: "login", verb: "log in" };
const words = (count: number) =>
  Array.from({ length: count }, (_, i) => `word${String(i)}`);
const WORD = ` ${WORD_TEXT}`;
const NEEDS_KIND = ' needs a kind: "synonym" or "verb-noun".';

describe("the example file", () => {
  it("gives the expected team variants", () => {
    const result = run({
      version: 1,
      groups: [
        SIGN_IN,
        {
          id: "click-select",
          kind: "synonym",
          variants: ["click", "select"],
          source: "discovered",
        },
        { id: "form", kind: "verb-noun", noun: "login", verb: "log in" },
        { id: "login-form", enabled: false },
      ],
      rejected: [{ variants: ["open", "close"] }],
    });
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.fileVersion).toBe(1);
    expect(result.variants).toEqual({
      groups: [
        {
          id: "sign-in",
          kind: "synonym",
          variants: ["log in", "sign in"],
          source: "team",
        },
        {
          id: "click-select",
          kind: "synonym",
          variants: ["click", "select"],
          source: "discovered",
        },
        {
          id: "form",
          kind: "verb-noun",
          noun: "login",
          verb: "log in",
          source: "team",
        },
      ],
      disabled: ["login-form"],
      rejected: [{ variants: ["open", "close"] }],
      seedPreferences: [],
    });
    expect(Object.isFrozen(result.variants)).toBe(true);
    expect(Object.isFrozen(result.variants.groups)).toBe(true);
    const [group] = result.variants.groups;
    expect(Object.isFrozen(group)).toBe(true);
    expect(group?.kind === "synonym" && Object.isFrozen(group.variants)).toBe(
      true,
    );
    expect(Object.isFrozen(result.variants.rejected[0]?.variants)).toBe(true);
  });
});

describe("top level and version", () => {
  it("an empty file gives no issues at all", () => {
    const result = checkVariants(null);
    expect(result.variants).toBe(EMPTY_TEAM_VARIANTS);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.fileVersion).toBeUndefined();
  });

  it("reads version 1, and warns for a map without a version", () => {
    expect(run({ version: 1 }).warnings).toEqual([]);
    expect(run({ version: 1 }).fileVersion).toBe(1);
    const result = run({ groups: [] });
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([
      { key: "version", line: undefined, message: VERSION_WARNING },
    ]);
  });

  it("a newer version is reported through fileVersion", () => {
    const result = run({ version: 2, groups: [SIGN_IN, { id: "Bad" }] });
    expect(result.fileVersion).toBe(2);
    expect(result.variants.groups).toHaveLength(1);
  });

  it("refuses a version that is not a whole number, 1 or more", () => {
    for (const version of ["1", 0, 1.5, true]) {
      const result = run({ version }, { version: 1 });
      expect(result.fileVersion).toBeUndefined();
      expect(result.errors).toEqual([
        {
          key: "version",
          line: 1,
          message: "version must be a whole number, 1 or more.",
        },
      ]);
    }
  });

  it("refuses a top level that is not a list of settings", () => {
    for (const value of [[1, 2], "text", 5, undefined]) {
      const result = checkVariants(value);
      expect(result.errors).toEqual([
        {
          key: "",
          line: undefined,
          message:
            "The file must be a list of settings, one `key: value` per line.",
        },
      ]);
      expect(result.variants).toBe(EMPTY_TEAM_VARIANTS);
    }
  });

  it("refuses groups or rejected that is not a list", () => {
    for (const name of ["groups", "rejected"]) {
      for (const value of ["x", {}]) {
        refused(
          { [name]: value },
          name,
          `${name} must be a list of word groups.`,
        );
      }
    }
  });
});

describe("groups", () => {
  it("accepts groups at the limits, and trims words", () => {
    for (const variants of [
      ["a", "b"],
      words(20),
      // The spaces around a word are not counted.
      [` ${"a".repeat(100)} `, "b"],
      // Next to the forbidden characters.
      ["a\u00a0b", "a\u00a1b", "café"],
    ]) {
      expect(groups({ ...AB, variants }).errors).toEqual([]);
    }
    expect(groups({ ...AB, id: "a".repeat(64) }).errors).toEqual([]);
    const spaced = groups({ ...AB, variants: ["  log in ", "sign in"] });
    expect(spaced.variants.groups[0]).toEqual({
      ...AB,
      variants: ["log in", "sign in"],
      source: "team",
    });
    const form = groups({ ...FORM, noun: " login ", verb: " log in " });
    expect(form.variants.groups[0]).toEqual({ ...FORM, source: "team" });
    const found = groups({ ...SIGN_IN, source: "discovered" });
    expect(found.variants.groups[0]).toMatchObject({ source: "discovered" });
  });

  it("refuses an entry that is not a map, or has no id", () => {
    refusedGroups(
      ["text", null],
      "",
      " must be a map with an id, a kind and its words.",
    );
    refusedGroups(
      [{ kind: "synonym", variants: ["a", "b"] }, { preferred: "a" }],
      "",
      " needs an id.",
    );
  });

  it("refuses an id that is not lower case with single hyphens", () => {
    const ids = ["Sign-in", "sign_in", "-a", "a-", "a--b", "", 5];
    refusedGroups(
      [
        ...[...ids, "a".repeat(65)].map((id) => ({ ...AB, id })),
        { id: "__proto__", preferred: "a" },
      ],
      ".id",
      ".id must be lower-case letters and digits, with single `-` between parts, up to 64 characters.",
    );
  });

  it("refuses a bad enabled, kind or source", () => {
    refusedGroups(
      [{ ...SIGN_IN, enabled: "no" }],
      ".enabled",
      ".enabled must be true or false.",
    );
    refusedGroups(
      [
        { ...AB, kind: "pair" },
        { id: "a", enabled: false, kind: "other" },
      ],
      ".kind",
      '.kind must be "synonym" or "verb-noun".',
    );
    refusedGroups(
      [
        { ...SIGN_IN, source: "team" },
        { id: "x", preferred: "a", source: "other" },
      ],
      ".source",
      '.source can only be "discovered", or left out.',
    );
    refusedGroups(
      [
        { id: "a", enabled: true },
        { id: "x", preferred: null },
        { id: "x", variants: ["a", "b"], preferred: "c" },
      ],
      "",
      NEEDS_KIND,
    );
  });

  it("refuses a missing list or word", () => {
    refusedGroups(
      [{ id: "a", kind: "synonym" }],
      "",
      " needs a variants list.",
    );
    refusedGroups(
      [{ id: "a", kind: "verb-noun", verb: "log in" }],
      "",
      " needs a noun.",
    );
    refusedGroups(
      [{ id: "a", kind: "verb-noun", noun: "login" }],
      "",
      " needs a verb.",
    );
  });

  it("refuses a setting of the other kind", () => {
    for (const name of ["noun", "verb"]) {
      refusedGroups(
        [{ ...SIGN_IN, [name]: "login" }],
        `.${name}`,
        `.${name} is only for the "verb-noun" kind. Use variants instead.`,
      );
    }
    refusedGroups(
      [{ ...FORM, variants: ["a", "b"] }],
      ".variants",
      '.variants is only for the "synonym" kind. Use noun and verb instead.',
    );
    refusedGroups(
      [{ ...FORM, preferred: "login" }],
      ".preferred",
      '.preferred is only for the "synonym" kind.',
    );
  });

  it("refuses a noun and verb that are the same word", () => {
    refusedGroups(
      [
        { ...FORM, noun: "Login", verb: " login " },
        { ...FORM, noun: "log  in" },
        { ...FORM, noun: "log in", enabled: false },
      ],
      "",
      ".noun and groups[1].verb must be different words.",
    );
  });

  it("refuses a variants value that is not a list of 2 to 20 words", () => {
    refusedGroups(
      [
        { ...AB, variants: words(21) },
        { ...AB, variants: ["a"] },
        { id: "a", enabled: false, variants: ["only"] },
        { ...AB, variants: ["one"], preferred: "folder" },
      ],
      ".variants",
      ".variants must have from 2 to 20 words.",
    );
    refusedGroups(
      [{ ...AB, variants: "a, b" }],
      ".variants",
      ".variants must be a list of words.",
    );
  });

  // Each is the second word, so that every word has to be looked at.
  it("refuses a word that is empty, too long or holds a hidden character", () => {
    const hidden = [
      0x00, 0x09, 0x0a, 0x7f, 0x85, 0x9f, 0x200e, 0x200f, 0x202a, 0x202e,
      0x2066, 0x2069,
    ].map((code) => `a${String.fromCodePoint(code)}b`);
    refusedGroups(
      [5, "", "   ", "a".repeat(101), ...hidden].map((word) => ({
        ...AB,
        variants: ["ok", word],
      })),
      ".variants[2]",
      `.variants[2]${WORD}`,
    );
    refusedGroups(
      [{ ...AB, variants: ["", "a"] }],
      ".variants[1]",
      `.variants[1]${WORD}`,
    );
    refusedGroups([{ ...FORM, noun: "" }], ".noun", `.noun${WORD}`);
    refusedGroups([{ ...FORM, verb: 5 }], ".verb", `.verb${WORD}`);
  });

  it("refuses two words that are the same after normalisation", () => {
    refusedGroups(
      [{ ...AB, variants: ["Log  In", "log in"] }],
      ".variants[2]",
      ".variants[2] repeats another word in the list. Letter case and extra spaces don't count as different.",
    );
  });

  it("reports every bad word, and a repeat that is not next to the first", () => {
    const result = groups({ ...AB, variants: ["b", "c", "", "B"] });
    expect(result.errors.map((issue) => issue.key)).toEqual([
      "groups[1].variants[3]",
      "groups[1].variants[4]",
    ]);
  });

  it("a duplicate id is an error naming both lines, and the duplicate is left out", () => {
    const other = { id: "sign-in", kind: "synonym", variants: ["x", "y"] };
    const result = run(
      { version: 1, groups: [SIGN_IN, other] },
      { "groups.0": 3, "groups.1.id": 8, "groups.1": 7 },
    );
    expect(result.errors).toEqual([
      {
        key: "groups[2].id",
        line: 8,
        message:
          "groups[2].id is already used by groups[1] on line 3. Each id can be used once.",
      },
    ]);
    expect(result.variants.groups).toHaveLength(1);
    expect(result.variants.groups[0]).toMatchObject({
      variants: ["log in", "sign in"],
    });
  });

  it("refuses an id used twice, whatever the two entries do", () => {
    const off = { id: "a", enabled: false };
    const short = { id: "a", preferred: "a" };
    for (const entries of [
      [off, off],
      [AB, short],
      [short, AB],
    ]) {
      const result = groups(...entries);
      expect(result.errors).toEqual([
        {
          key: "groups[2].id",
          line: undefined,
          message:
            "groups[2].id is already used by groups[1]. Each id can be used once.",
        },
      ]);
    }
    expect(groups(off, off).variants.disabled).toEqual(["a"]);
    // A third use still names the first.
    expect(groups(AB, AB, AB).errors[1]?.message).toBe(
      "groups[3].id is already used by groups[1]. Each id can be used once.",
    );
  });

  it("switches a group off with enabled: false, without adding a group", () => {
    for (const entry of [
      { id: "x", enabled: false },
      { id: "x", enabled: false, kind: "synonym" },
      { ...SIGN_IN, id: "x", enabled: false },
      { id: "x", enabled: false, preferred: "a" },
      { ...SIGN_IN, id: "x", enabled: false, preferred: "SIGN IN" },
      { id: "x", enabled: false, kind: "verb-noun", preferred: "a" },
    ]) {
      const result = groups(entry);
      expect(result.errors).toEqual([]);
      expect(result.variants).toEqual({
        ...EMPTY_TEAM_VARIANTS,
        disabled: ["x"],
      });
    }
  });

  it("bad entries are left out and good ones kept", () => {
    const result = runWith({
      groups: [{ id: "BAD" }, SIGN_IN],
      rejected: [{ variants: ["open", "close"] }],
    });
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.variants.groups).toHaveLength(1);
    expect(result.variants.rejected).toHaveLength(1);
  });

  it("an unknown group or top-level key warns with a hint", () => {
    const result = groups({ id: "a", kind: "synonym", varients: ["a", "b"] });
    expect(result.warnings).toEqual([
      {
        key: "groups[1].varients",
        line: undefined,
        message: 'Unknown key "varients" is ignored. Did you mean "variants"?',
      },
    ]);
    expect(result.errors).toHaveLength(1);
    expect(runWith({ group: [] }).warnings).toEqual([
      {
        key: "group",
        line: undefined,
        message: 'Unknown key "group" is ignored. Did you mean "groups"?',
      },
    ]);
  });

  it("takes 1000 groups, and none of 1001", () => {
    const many = Array.from({ length: 1001 }, (_, i) => ({
      ...AB,
      id: `g${String(i)}`,
    }));
    refused(
      { groups: many },
      "groups",
      "groups must have from 0 to 1000 entries.",
    );
    expect(groups(...many.slice(0, 1000)).errors).toEqual([]);
  });
});

describe("rejected", () => {
  it("reads rejected groups", () => {
    const result = runWith({ rejected: [{ variants: [" open ", "close"] }] });
    expect(result.errors).toEqual([]);
    expect(result.variants.rejected).toEqual([{ variants: ["open", "close"] }]);
  });

  it("duplicates by words warn, whatever the order and case", () => {
    const result = run(
      {
        version: 1,
        rejected: [
          { variants: ["open", "close"] },
          { variants: ["CLOSE", "Open"] },
        ],
      },
      { "rejected.1": 9 },
    );
    expect(result.errors).toEqual([]);
    expect(result.variants.rejected).toEqual([{ variants: ["open", "close"] }]);
    expect(result.warnings).toEqual([
      {
        key: "rejected[2]",
        line: 9,
        message:
          "rejected[2] has the same words as an earlier rejected entry, so it is ignored.",
      },
    ]);
  });

  it("an unknown key warns with a hint", () => {
    const result = runWith({
      rejected: [{ varients: ["a", "b"], variants: ["c", "d"] }],
    });
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([
      {
        key: "rejected[1].varients",
        line: undefined,
        message: 'Unknown key "varients" is ignored. Did you mean "variants"?',
      },
    ]);
  });

  it("refuses a bad entry", () => {
    for (const entry of ["x", null]) {
      refused(
        { rejected: [entry] },
        "rejected[1]",
        "rejected[1] must be a map with a variants list.",
      );
    }
    refused(
      { rejected: [{}] },
      "rejected[1]",
      "rejected[1] needs a variants list.",
    );
    for (const variants of [["a"], words(21)]) {
      refused(
        { rejected: [{ variants }] },
        "rejected[1].variants",
        "rejected[1].variants must have from 2 to 20 words.",
      );
    }
  });

  it("goes on after a bad entry, and finds a repeat further on", () => {
    const open = { variants: ["open", "close"] };
    const other = { variants: ["a", "b"] };
    const result = runWith({
      rejected: ["x", { variants: ["a"] }, open, other, open],
    });
    expect(result.errors.map((issue) => issue.key)).toEqual([
      "rejected[1]",
      "rejected[2].variants",
    ]);
    expect(result.warnings.map((issue) => issue.key)).toEqual(["rejected[5]"]);
    expect(result.variants.rejected).toEqual([open, other]);
  });

  it("takes 1000 entries, and none of 1001", () => {
    const entries = Array.from({ length: 1001 }, (_, i) => ({
      variants: [`a${String(i)}`, "b"],
    }));
    refused(
      { rejected: entries },
      "rejected",
      "rejected must have from 0 to 1000 entries.",
    );
    expect(runWith({ rejected: entries.slice(0, 1000) }).errors).toEqual([]);
  });
});

describe("safety", () => {
  it("__proto__ as a key does nothing harmful", () => {
    const polluted: unknown = JSON.parse(
      '{"version":1,"__proto__":{"groups":[{"id":"x"}]},"groups":[{"__proto__":{"id":"y"},"id":"a","kind":"synonym","variants":["a","b"]}]}',
    );
    const result = checkVariants(polluted);
    expect(result.variants.groups).toHaveLength(1);
    expect(result.variants.groups[0]?.id).toBe("a");
    expect(result.warnings.map((w) => w.key)).toEqual([
      "__proto__",
      "groups[1].__proto__",
    ]);
    expect(Object.hasOwn({}, "groups")).toBe(false);
  });

  it("an inherited-looking key is not read", () => {
    const result = checkVariants({ version: 1, toString: 1 });
    expect(result.errors).toEqual([]);
    expect(result.variants).toEqual(EMPTY_TEAM_VARIANTS);
    expect(result.warnings).toEqual([
      {
        key: "toString",
        line: undefined,
        message: 'Unknown key "toString" is ignored.',
      },
    ]);
  });

  it("keeps at most MAX_ISSUES errors and says how many more", () => {
    const bad = Array.from({ length: 25 }, () => ({ id: "BAD" }));
    const result = groups(...bad);
    expect(result.errors.length).toBe(MAX_ISSUES + 1);
    expect(result.errors[MAX_ISSUES]?.message).toMatch(
      /more problems not shown/,
    );
  });

  it("does not echo a word's value", () => {
    const result = groups({
      id: "a",
      kind: "synonym",
      variants: ["TOPSECRET".repeat(50), "b"],
    });
    expect(JSON.stringify(result.errors)).not.toContain("TOPSECRET");
  });
});

describe("rejectedKey", () => {
  it("ignores order, case, outer and inner spacing, and repeats", () => {
    expect(rejectedKey(["Open", "close"])).toBe(
      rejectedKey(["CLOSE ", "open"]),
    );
    expect(rejectedKey(["log   in", "x"])).toBe(
      rejectedKey(["x", "LOG IN", "x"]),
    );
  });

  it("sorts and joins with a line break", () => {
    expect(rejectedKey(["b", "A", "a"])).toBe("a\nb");
  });

  it("different words give different keys", () => {
    expect(rejectedKey(["a", "b"])).not.toBe(rejectedKey(["a", "c"]));
    expect(rejectedKey(["a b", "c"])).not.toBe(rejectedKey(["a", "b c"]));
  });
});

describe("preferred", () => {
  const PROJECT = {
    id: "project",
    kind: "synonym",
    variants: ["Work  Space", "project"],
  };

  it("takes the spelling from the list", () => {
    const result = groups({ ...PROJECT, preferred: "  work space " });
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.variants.groups[0]).toEqual({
      ...PROJECT,
      source: "team",
      preferred: "Work  Space",
    });
    expect(Object.isFrozen(result.variants.groups[0])).toBe(true);
  });

  it.each([
    ["left out", PROJECT],
    ["empty", { ...PROJECT, preferred: null }],
  ])("leaves the property off when %s", (_name, entry) => {
    const result = groups(entry);
    expect(result.errors).toEqual([]);
    expect(result.variants.groups[0]).not.toHaveProperty("preferred");
  });

  it("refuses a word that is not in the list", () => {
    refusedGroups(
      [
        { ...PROJECT, preferred: "folder" },
        { ...PROJECT, preferred: "constructor" },
        { id: "x", enabled: false, variants: ["a", "b"], preferred: "c" },
      ],
      ".preferred",
      ".preferred must be one of the words in groups[1].variants.",
    );
  });

  it("refuses a bad word, with or without a list, without repeating it", () => {
    const bad = [
      `a${String.fromCodePoint(0x1b)}b`,
      `a${String.fromCodePoint(0x202e)}b`,
      "z".repeat(101),
      5,
      "   ",
    ];
    refusedGroups(
      [
        ...bad.flatMap((preferred) => [
          { id: "x", preferred },
          { ...PROJECT, preferred },
        ]),
        { id: "x", enabled: false, preferred: 3 },
      ],
      ".preferred",
      `.preferred${WORD}`,
    );
  });

  it("keeps a short form apart from a full group in the same file", () => {
    const result = run(
      {
        version: 1,
        groups: [
          { ...PROJECT, preferred: "project" },
          { id: "dropdown", preferred: " Drop Down ", source: "discovered" },
        ],
      },
      { "groups.1.preferred": 8 },
    );
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.variants.groups.map((group) => group.id)).toEqual([
      "project",
    ]);
    expect(result.variants.disabled).toEqual([]);
    expect(result.variants.seedPreferences).toEqual([
      {
        id: "dropdown",
        preferred: "Drop Down",
        key: "groups[2].preferred",
        line: 8,
      },
    ]);
    expect(Object.isFrozen(result.variants.seedPreferences)).toBe(true);
    expect(Object.isFrozen(result.variants.seedPreferences[0])).toBe(true);
  });

  it("treats empty group keys as not set in a short form", () => {
    const result = groups({
      id: "dropdown",
      kind: null,
      variants: null,
      preferred: "dropdown",
    });
    expect(result.errors).toEqual([]);
    expect(result.variants.seedPreferences).toHaveLength(1);
  });

  it.each(["variants", "noun", "verb"])(
    "needs a kind when %s is set",
    (name) => {
      const value = name === "variants" ? ["a", "b"] : "a";
      const result = groups({ id: "x", preferred: "a", [name]: value });
      expect(result.errors.map((issue) => issue.message)).toContain(
        'groups[1] needs a kind: "synonym" or "verb-noun".',
      );
      expect(result.variants.seedPreferences).toEqual([]);
    },
  );

  it("takes names like constructor and __proto__ as plain text", () => {
    const result = groups({ id: "constructor", preferred: "__proto__" });
    expect(result.errors).toEqual([]);
    expect(result.variants.seedPreferences[0]?.preferred).toBe("__proto__");
  });
});
