import { describe, expect, it } from "vitest";
import { MAX_ISSUES, checkConfig } from "./check-config.js";
import type { ConfigCheckResult } from "./check-config.js";
import { DEFAULT_CONFIG } from "./config-defaults.js";
import type { ConfigPath, TulisConfig } from "./config-types.js";

const VERSION_WARNING =
  "No version line, so the file is read as version 1. Add `version: 1` at the top.";
const GLOB_ITEM_TEXT =
  "must be a relative pattern using `/`, without `..`, a leading `/` or `!`, or a backslash, up to 500 characters.";

/** Checks `value` with a fake lineOf built from a map of "a.0.b" paths to lines. */
function run(
  value: unknown,
  lines: Readonly<Record<string, number>> = {},
): ConfigCheckResult {
  const lineOf = (path: ConfigPath): number | undefined =>
    Object.hasOwn(lines, path.join(".")) ? lines[path.join(".")] : undefined;
  return checkConfig(value, lineOf);
}

/** Checks `{ version: 1, ...extra }`. */
function runWith(
  extra: Record<string, unknown>,
  lines: Readonly<Record<string, number>> = {},
): ConfigCheckResult {
  return run({ version: 1, ...extra }, lines);
}

/** The path lineOf is asked about for a key: "a.b[2]" is "a.b.1". */
function pathOf(key: string): string {
  return key.replace(/\[(\d+)\]/g, (_, n) => `.${String(Number(n) - 1)}`);
}

/** Expects `extra` to give this one error, with its line. Returns the config. */
function refused(
  extra: Record<string, unknown>,
  key: string,
  message: string,
): TulisConfig {
  const result = runWith(extra, { [pathOf(key)]: 7 });
  expect(
    { errors: result.errors, warnings: result.warnings },
    JSON.stringify(extra),
  ).toEqual({ errors: [{ key, line: 7, message }], warnings: [] });
  return result.config;
}

/** As `refused` for each bad value, with every setting left at its default. */
function refusedAll(
  bads: readonly unknown[],
  make: (bad: unknown) => Record<string, unknown>,
  key: string,
  message: string,
): void {
  for (const bad of bads) {
    const config = refused(make(bad), key, message);
    expect(config, JSON.stringify(make(bad))).toEqual(DEFAULT_CONFIG);
  }
}

function globs(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `docs/${String(i)}/*.md`);
}

describe("defaults and version", () => {
  it("an empty file gives the defaults and the version warning", () => {
    for (const value of [null, {}, { version: null }]) {
      const result = checkConfig(value);
      expect(result.config).toEqual(DEFAULT_CONFIG);
      expect(result.errors).toEqual([]);
      expect(result.warnings).toEqual([
        { key: "version", line: undefined, message: VERSION_WARNING },
      ]);
      expect(result.fileVersion).toBeUndefined();
    }
  });

  it("reads version 1 and a newer version without an issue", () => {
    for (const version of [1, 2]) {
      const result = run({ version });
      expect(result.config).toEqual(DEFAULT_CONFIG);
      expect(result.errors).toEqual([]);
      expect(result.warnings).toEqual([]);
      expect(result.fileVersion).toBe(version);
    }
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
    for (const value of [42, "text", [1, 2], true, undefined]) {
      const result = checkConfig(value);
      expect(result.config).toEqual(DEFAULT_CONFIG);
      expect(result.errors).toEqual([
        {
          key: "",
          line: undefined,
          message:
            "The file must be a list of settings, one `key: value` per line.",
        },
      ]);
    }
  });
});

describe("a full valid file", () => {
  it("comes back as written", () => {
    const input = {
      version: 1,
      prodBranch: "release/v2",
      threshold: 0.9,
      minDocs: 3,
      maxFileSize: "2MB",
      include: ["guides/**/*.md"],
      exclude: ["guides/old/**"],
      defaultExcludes: false,
      docTypes: {
        frontmatterKey: "kind",
        rules: [
          { type: "How to", include: ["guides/how-to/**"] },
          { type: "Reference_1", include: ["ref/**", "api/**"] },
        ],
      },
      tuning: {
        docTypeMinDocs: 7,
        confidenceWeights: { share: 0.5, docs: 0.1, recency: 0.3, history: 0 },
        historyMaxCommits: 100,
        bulkCommitMaxFiles: 10,
        templateMaxEditDistance: 3,
        recencyHalfLifeDays: 365,
      },
    };
    const result = run(input);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    const expected: TulisConfig = {
      prodBranch: "release/v2",
      threshold: 0.9,
      minDocs: 3,
      maxFileSize: 2097152,
      include: ["guides/**/*.md"],
      exclude: ["guides/old/**"],
      defaultExcludes: false,
      docTypes: {
        frontmatterKey: "kind",
        rules: [
          { type: "How to", include: ["guides/how-to/**"] },
          { type: "Reference_1", include: ["ref/**", "api/**"] },
        ],
      },
      tuning: input.tuning,
    };
    expect(result.config).toEqual(expected);
  });
});

describe("simple settings", () => {
  it("accepts each at its limits", () => {
    for (const [name, value, read] of [
      ["prodBranch", "trunk", "trunk"],
      ["threshold", 0.5, 0.5],
      ["threshold", 1, 1],
      ["threshold", 0.75, 0.75],
      ["minDocs", 1, 1],
      ["minDocs", 1000000, 1000000],
      ["maxFileSize", "1KB", 1024],
      ["maxFileSize", "10MB", 10485760],
      ["maxFileSize", 2048, 2048],
      ["defaultExcludes", false, false],
    ] as const) {
      const result = runWith({ [name]: value });
      expect(result.errors).toEqual([]);
      expect(result.config[name]).toBe(read);
    }
  });

  it("refuses a bad branch name or threshold", () => {
    refusedAll(
      ["bad name", "", 5],
      (prodBranch) => ({ prodBranch }),
      "prodBranch",
      "prodBranch must be a valid git branch name.",
    );
    refusedAll(
      [0.49, 1.01, "0.8", NaN, Infinity],
      (threshold) => ({ threshold }),
      "threshold",
      "threshold must be a number from 0.5 to 1, for example 0.8 for 80%.",
    );
  });

  it("refuses a bad minDocs or defaultExcludes", () => {
    refusedAll(
      [0, 1000001, 2.5, "5"],
      (minDocs) => ({ minDocs }),
      "minDocs",
      "minDocs must be a whole number from 1 to 1000000.",
    );
    refusedAll(
      ["true", 1],
      (defaultExcludes) => ({ defaultExcludes }),
      "defaultExcludes",
      "defaultExcludes must be true or false.",
    );
  });

  it("refuses a bad maxFileSize, or one out of range", () => {
    refusedAll(
      ["big", "1GB", true, -5, 1.5],
      (maxFileSize) => ({ maxFileSize }),
      "maxFileSize",
      "maxFileSize must be a size such as 1MB or 500KB, or a whole number of bytes.",
    );
    refusedAll(
      [1023, "10241KB", 0, 10485761],
      (maxFileSize) => ({ maxFileSize }),
      "maxFileSize",
      "maxFileSize must be from 1KB to 10MB.",
    );
  });
});

describe("glob lists", () => {
  it("accepts good globs, and `..` inside a name", () => {
    const include = [
      "a/*.md",
      "**/x?.mdx",
      "a".repeat(500),
      "docs/{a,b}/**",
      "a..b/*.md",
      "{a,b}/**/*.md",
      "[a-c]?.md",
      "(a|b).md",
      "[a-]x",
    ];
    const result = runWith({ include });
    expect(result.errors).toEqual([]);
    expect(result.config.include).toEqual(include);
  });

  it("limits the number of globs", () => {
    expect(runWith({ include: globs(200) }).errors).toEqual([]);
    expect(runWith({ exclude: [] }).errors).toEqual([]);
    refusedAll(
      [globs(201), []],
      (include) => ({ include }),
      "include",
      "include must have from 1 to 200 patterns.",
    );
    refusedAll(
      [globs(201)],
      (exclude) => ({ exclude }),
      "exclude",
      "exclude must have from 0 to 200 patterns.",
    );
  });

  it("refuses a value that is not a list", () => {
    refusedAll(
      ["a/*.md", 5, { a: 1 }],
      (exclude) => ({ exclude }),
      "exclude",
      "exclude must be a list of file patterns.",
    );
  });

  // One bad item sends the whole list to its default.
  it("refuses an item that is no relative pattern", () => {
    refusedAll(
      [
        "",
        "a".repeat(501),
        "a\u0001b",
        "a\u007fb",
        "a\nb",
        "/docs/*.md",
        "!docs/*.md",
        "C:docs",
        "c:docs",
        "docs\\a.md",
        "docs/../a.md",
        "../a.md",
        "docs/..",
        "/+(a)",
        5,
        null,
      ],
      (bad) => ({ include: ["ok/*.md", bad] }),
      "include[2]",
      `include[2] ${GLOB_ITEM_TEXT}`,
    );
  });

  const SYNTAX =
    "uses pattern syntax Tulis doesn't support: extended patterns such as `+(a|b)`, classes such as `[[:alpha:]]`, and reversed ranges such as `[z-a]`.";

  it("refuses unsupported syntax in each list that takes patterns", () => {
    refusedAll(
      ["docs/+(a|b).md", "docs/[[:alpha:]].md", "docs/[z-a].md"],
      (bad) => ({ include: ["ok/*.md", bad] }),
      "include[2]",
      `include[2] ${SYNTAX}`,
    );
    refusedAll(
      ["*(a)", "?(a)", "+(a)", "@(a)", "x/!(a)"],
      (bad) => ({ exclude: [bad] }),
      "exclude[1]",
      `exclude[1] ${SYNTAX}`,
    );
    refusedAll(
      ["x/[z-a]", "[[:digit:]]", "a/@(b|c)"],
      (bad) => ({
        docTypes: { rules: [{ type: "A", include: ["ok/**", bad] }] },
      }),
      "docTypes.rules[1].include[2]",
      `docTypes.rules[1].include[2] ${SYNTAX}`,
    );
  });

  it("reports every bad item", () => {
    const result = runWith({ include: ["+(a)", "ok", "[z-a]", "\\bad"] });
    expect(result.errors.map((issue) => issue.key)).toEqual([
      "include[1]",
      "include[3]",
      "include[4]",
    ]);
    const mixed = runWith({ exclude: ["/a", "b", "!c"] });
    expect(mixed.errors.map((issue) => issue.key)).toEqual([
      "exclude[1]",
      "exclude[3]",
    ]);
  });
});

describe("docTypes", () => {
  const rule = { type: "A", include: ["a/**"] };
  const withRules = (rules: unknown) => ({ docTypes: { rules } });

  it("accepts the frontmatter key, the rules and their include at the limits", () => {
    for (const frontmatterKey of ["type", "_x", "a-b_9", "a".repeat(64)]) {
      const { config } = runWith({ docTypes: { frontmatterKey } });
      expect(config.docTypes.frontmatterKey).toBe(frontmatterKey);
    }
    const hundred = Array.from({ length: 100 }, () => rule);
    expect(runWith(withRules(hundred)).config.docTypes.rules).toHaveLength(100);
    const fifty = withRules([{ type: "A", include: globs(50) }]);
    expect(runWith(fifty).errors).toEqual([]);
  });

  it("refuses a bad frontmatterKey, docTypes or rules", () => {
    refusedAll(
      ["", "9a", "a b", "a".repeat(65), 5],
      (frontmatterKey) => ({ docTypes: { frontmatterKey } }),
      "docTypes.frontmatterKey",
      "docTypes.frontmatterKey must be a frontmatter key name: letters, digits, `_` or `-`, starting with a letter or `_`, up to 64 characters.",
    );
    refusedAll(
      ["x", 5, []],
      (docTypes) => ({ docTypes }),
      "docTypes",
      "docTypes must be a map of settings.",
    );
    refusedAll(
      [{}],
      withRules,
      "docTypes.rules",
      "docTypes.rules must be a list of rules.",
    );
    refusedAll(
      [Array.from({ length: 101 }, () => rule)],
      withRules,
      "docTypes.rules",
      "docTypes.rules must have from 0 to 100 rules.",
    );
  });

  it("refuses a rule that is not a map or misses a part", () => {
    refusedAll(
      ["oops", null],
      (bad) => withRules([rule, bad]),
      "docTypes.rules[2]",
      "docTypes.rules[2] must be a map with type and include.",
    );
    refusedAll(
      [{ include: ["a"] }, { type: null, include: ["a"] }],
      (bad) => withRules([bad]),
      "docTypes.rules[1]",
      "docTypes.rules[1] needs a type.",
    );
    refusedAll(
      [{ type: "A" }, { type: "A", include: null }],
      (bad) => withRules([bad]),
      "docTypes.rules[1]",
      "docTypes.rules[1] needs an include list.",
    );
  });

  it("refuses a bad type or include list in a rule", () => {
    refusedAll(
      ["", " a", "a/b", "a".repeat(65), 5],
      (type) => withRules([{ type, include: ["a"] }]),
      "docTypes.rules[1].type",
      "docTypes.rules[1].type must be a name of letters, digits, spaces, `_` or `-`, up to 64 characters.",
    );
    refusedAll(
      [[], globs(51)],
      (include) => withRules([{ type: "A", include }]),
      "docTypes.rules[1].include",
      "docTypes.rules[1].include must have from 1 to 50 patterns.",
    );
    refusedAll(
      ["a"],
      (include) => withRules([{ type: "A", include }]),
      "docTypes.rules[1].include",
      "docTypes.rules[1].include must be a list of file patterns.",
    );
    refusedAll(
      ["/bad"],
      (bad) => withRules([rule, { type: "B", include: ["ok", bad] }]),
      "docTypes.rules[2].include[2]",
      `docTypes.rules[2].include[2] ${GLOB_ITEM_TEXT}`,
    );
  });

  it("keeps the frontmatterKey when one bad rule empties the list", () => {
    const result = runWith({
      docTypes: { frontmatterKey: "kind", rules: [rule, { type: "B" }] },
    });
    expect(result.errors).toHaveLength(1);
    expect(result.config.docTypes.rules).toEqual([]);
    expect(result.config.docTypes.frontmatterKey).toBe("kind");
  });

  it("keeps the rules when the frontmatterKey is bad", () => {
    const result = runWith({ docTypes: { frontmatterKey: "", rules: [rule] } });
    expect(result.errors).toHaveLength(1);
    expect(result.config.docTypes.rules).toEqual([rule]);
  });

  it("reports every problem of every rule", () => {
    const result = runWith(withRules(["oops", { type: 5, include: ["/bad"] }]));
    expect(result.errors.map((issue) => issue.key)).toEqual([
      "docTypes.rules[1]",
      "docTypes.rules[2].type",
      "docTypes.rules[2].include[1]",
    ]);
  });
});

describe("tuning", () => {
  it("refuses a tuning or confidenceWeights that is not a map", () => {
    refusedAll(
      [5],
      (tuning) => ({ tuning }),
      "tuning",
      "tuning must be a map of settings.",
    );
    refusedAll(
      [[1]],
      (confidenceWeights) => ({ tuning: { confidenceWeights } }),
      "tuning.confidenceWeights",
      "tuning.confidenceWeights must be a map of weights.",
    );
  });

  const integers: readonly (readonly [string, number, number])[] = [
    ["docTypeMinDocs", 1, 1000000],
    ["historyMaxCommits", 1, 1000000],
    ["bulkCommitMaxFiles", 1, 1000000],
    ["templateMaxEditDistance", 0, 5],
    ["recencyHalfLifeDays", 1, 36500],
  ];

  it.each(integers)("tuning.%s", (name, min, max) => {
    for (const ok of [min, max]) {
      const result = runWith({ tuning: { [name]: ok } });
      expect(result.errors).toEqual([]);
      expect(result.config.tuning).toEqual({
        ...DEFAULT_CONFIG.tuning,
        [name]: ok,
      });
    }
    refusedAll(
      [min - 1, max + 1, 1.5, "2"],
      (bad) => ({ tuning: { [name]: bad } }),
      `tuning.${name}`,
      `tuning.${name} must be a whole number from ${String(min)} to ${String(max)}.`,
    );
  });

  it("fills partial weights from the defaults", () => {
    const result = runWith({ tuning: { confidenceWeights: { share: 1 } } });
    expect(result.errors).toEqual([]);
    expect(result.config.tuning.confidenceWeights).toEqual({
      share: 1,
      docs: 0.2,
      recency: 0.2,
      history: 0.2,
    });
  });

  it("refuses weights that are all zero", () => {
    refusedAll(
      [{ share: 0, docs: 0, recency: 0, history: 0 }],
      (confidenceWeights) => ({ tuning: { confidenceWeights } }),
      "tuning.confidenceWeights",
      "tuning.confidenceWeights needs at least one weight above 0.",
    );
    // Any one weight above 0 is enough.
    const none = { share: 0, docs: 0, recency: 0, history: 0 };
    for (const name of ["share", "docs", "recency", "history"]) {
      const confidenceWeights = { ...none, [name]: 0.5 };
      const { errors } = runWith({ tuning: { confidenceWeights } });
      expect(errors, name).toEqual([]);
    }
  });

  it("refuses one bad weight and keeps the others", () => {
    const good = { share: 0.9, docs: 0.5, recency: 0.6, history: 0.7 };
    const defaults = { share: 0.4, docs: 0.2, recency: 0.2, history: 0.2 };
    for (const name of ["share", "docs", "recency", "history"] as const) {
      for (const bad of [1.01, -0.1, "1", NaN]) {
        const config = refused(
          { tuning: { confidenceWeights: { ...good, [name]: bad } } },
          `tuning.confidenceWeights.${name}`,
          `tuning.confidenceWeights.${name} must be a number from 0 to 1.`,
        );
        expect(config.tuning.confidenceWeights).toEqual({
          ...good,
          [name]: defaults[name],
        });
      }
    }
  });
});

describe("unknown keys", () => {
  it("warns at the top level, with a hint", () => {
    const result = runWith({ thresold: 0.9 }, { thresold: 5 });
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([
      {
        key: "thresold",
        line: 5,
        message: 'Unknown key "thresold" is ignored. Did you mean "threshold"?',
      },
    ]);
    expect(result.config.threshold).toBe(0.8);
  });

  it("warns without a hint when nothing is close", () => {
    const result = runWith({ zzzzzzzz: 1 });
    expect(result.warnings).toEqual([
      {
        key: "zzzzzzzz",
        line: undefined,
        message: 'Unknown key "zzzzzzzz" is ignored.',
      },
    ]);
  });

  it("warns inside tuning", () => {
    const result = runWith(
      { tuning: { historyMaxCommit: 5 } },
      { "tuning.historyMaxCommit": 12 },
    );
    expect(result.warnings).toEqual([
      {
        key: "tuning.historyMaxCommit",
        line: 12,
        message:
          'Unknown key "historyMaxCommit" is ignored. Did you mean "historyMaxCommits"?',
      },
    ]);
  });

  it("warns inside docTypes", () => {
    const result = runWith({ docTypes: { rule: [] } });
    expect(result.warnings).toEqual([
      {
        key: "docTypes.rule",
        line: undefined,
        message: 'Unknown key "rule" is ignored. Did you mean "rules"?',
      },
    ]);
  });

  it("warns inside a rule and inside confidenceWeights", () => {
    const result = runWith(
      {
        docTypes: { rules: [{ type: "A", include: ["a"], extra: 1 }] },
        tuning: { confidenceWeights: { share: 0.5, bogus: 1 } },
      },
      { "docTypes.rules.0.extra": 3, "tuning.confidenceWeights.bogus": 4 },
    );
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([
      {
        key: "docTypes.rules[1].extra",
        line: 3,
        message: 'Unknown key "extra" is ignored.',
      },
      {
        key: "tuning.confidenceWeights.bogus",
        line: 4,
        message: 'Unknown key "bogus" is ignored.',
      },
    ]);
  });

  it("keeps escape and bidi characters out of the message and key", () => {
    const rightToLeft = String.fromCodePoint(0x202e);
    const name = "bad\u001b[31m" + rightToLeft + "evil";
    const result = runWith({ [name]: 1 });
    expect(result.warnings).toHaveLength(1);
    const [warning] = result.warnings;
    for (const text of [warning?.key, warning?.message]) {
      expect(text).toBeDefined();
      expect(text).not.toContain("\u001b");
      expect(text).not.toContain(rightToLeft);
    }
  });

  it("cuts a long unknown key", () => {
    const result = runWith({ ["k".repeat(500)]: 1 });
    expect(result.warnings[0]?.key.length).toBeLessThan(70);
    expect(result.warnings[0]?.message.length).toBeLessThan(120);
  });
});

describe("inherited names", () => {
  it("treats constructor and toString as unknown keys", () => {
    const result = runWith({ constructor: 1, toString: 2 });
    expect(result.errors).toEqual([]);
    expect(result.warnings.map((issue) => issue.key)).toEqual([
      "constructor",
      "toString",
    ]);
    expect(result.config).toEqual(DEFAULT_CONFIG);
  });

  it("does not read inherited values for known keys", () => {
    const result = checkConfig(Object.create({ threshold: 0.6, version: 1 }));
    expect(result.config.threshold).toBe(0.8);
    expect(result.fileVersion).toBeUndefined();
  });

  it("treats an own __proto__ key as unknown", () => {
    const input: unknown = JSON.parse(
      '{"version": 1, "__proto__": {"threshold": 0.6}}',
    );
    const result = checkConfig(input);
    expect(result.warnings).toEqual([
      {
        key: "__proto__",
        line: undefined,
        message: 'Unknown key "__proto__" is ignored.',
      },
    ]);
    expect(result.config.threshold).toBe(0.8);
  });
});

describe("the issue cap", () => {
  it("keeps 20 warnings and counts the rest", () => {
    const input: Record<string, unknown> = { version: 1 };
    for (let i = 0; i < 25; i++) {
      input[`zzzzzzzzzz${String(i)}`] = i;
    }
    const result = checkConfig(input);
    expect(MAX_ISSUES).toBe(20);
    expect(result.warnings).toHaveLength(21);
    expect(result.warnings[20]).toEqual({
      key: "",
      line: undefined,
      message: "5 more warnings not shown.",
    });
    expect(result.warnings[19]?.key).toBe("zzzzzzzzzz19");
  });

  it("keeps 20 errors and counts the rest", () => {
    const result = runWith({ include: Array.from({ length: 30 }, () => "/x") });
    expect(result.errors).toHaveLength(21);
    expect(result.errors[20]).toEqual({
      key: "",
      line: undefined,
      message: "10 more problems not shown.",
    });
  });

  it("adds nothing at exactly 20", () => {
    const input: Record<string, unknown> = { version: 1 };
    for (let i = 0; i < 20; i++) {
      input[`zzzzzzzzzz${String(i)}`] = i;
    }
    expect(checkConfig(input).warnings).toHaveLength(20);
  });
});

describe("safety", () => {
  function expectFrozen(config: TulisConfig): void {
    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.include)).toBe(true);
    expect(Object.isFrozen(config.exclude)).toBe(true);
    expect(Object.isFrozen(config.docTypes)).toBe(true);
    expect(Object.isFrozen(config.docTypes.rules)).toBe(true);
    for (const rule of config.docTypes.rules) {
      expect(Object.isFrozen(rule)).toBe(true);
      expect(Object.isFrozen(rule.include)).toBe(true);
    }
    expect(Object.isFrozen(config.tuning)).toBe(true);
    expect(Object.isFrozen(config.tuning.confidenceWeights)).toBe(true);
  }

  it("freezes every level and shares nothing with the input", () => {
    const input = {
      version: 1,
      include: ["a/**"],
      exclude: ["b/**"],
      docTypes: {
        frontmatterKey: "kind",
        rules: [{ type: "A", include: ["c/**"] }],
      },
      tuning: { confidenceWeights: { share: 0.7 } },
    };
    const result = checkConfig(input);
    expectFrozen(result.config);
    const before = structuredClone(result.config);

    input.include.push("changed");
    input.exclude[0] = "changed";
    input.docTypes.rules[0]?.include.push("changed");
    if (input.docTypes.rules[0] !== undefined) {
      input.docTypes.rules[0].type = "Changed";
    }
    input.docTypes.rules.push({ type: "B", include: ["x"] });
    input.tuning.confidenceWeights.share = 0.1;
    expect(result.config).toEqual(before);
  });

  it("freezes the defaults result too", () => {
    expectFrozen(checkConfig({ version: 1 }).config);
    expectFrozen(checkConfig(5).config);
  });

  it("never puts the bad value in a message", () => {
    const evil = "evil\u001b[31m";
    const result = runWith({
      prodBranch: evil,
      threshold: evil,
      minDocs: evil,
      maxFileSize: evil,
      include: [evil, `/${evil}`],
      exclude: evil,
      defaultExcludes: evil,
      docTypes: {
        frontmatterKey: evil,
        rules: [evil, { type: evil, include: [evil] }],
      },
      tuning: {
        docTypeMinDocs: evil,
        confidenceWeights: { share: evil },
        recencyHalfLifeDays: evil,
      },
    });
    expect(result.errors.length).toBeGreaterThan(5);
    for (const issue of result.errors) {
      expect(issue.message).not.toContain("evil");
      expect(issue.key).not.toContain("evil");
    }
  });

  it("never throws on odd input", () => {
    const odd: unknown[] = [
      undefined,
      () => 1,
      Symbol("s"),
      10n,
      new Date(0),
      [[]],
      { version: {}, include: [[]], docTypes: { rules: [null, []] } },
    ];
    for (const value of odd) {
      expect(() => checkConfig(value)).not.toThrow();
    }
  });
});

describe("null means not set", () => {
  it("gives the defaults with no issues", () => {
    for (const extra of [
      {
        prodBranch: null,
        threshold: null,
        minDocs: null,
        maxFileSize: null,
        include: null,
        exclude: null,
        defaultExcludes: null,
        docTypes: null,
        tuning: null,
      },
      { docTypes: { frontmatterKey: null, rules: null } },
      {
        tuning: {
          docTypeMinDocs: null,
          confidenceWeights: null,
          historyMaxCommits: null,
        },
      },
    ]) {
      const result = runWith(extra);
      expect(result.errors).toEqual([]);
      expect(result.warnings).toEqual([]);
      expect(result.config).toEqual(DEFAULT_CONFIG);
    }
  });

  it("gives a null weight its default", () => {
    const result = runWith({
      tuning: { confidenceWeights: { share: null, docs: 0.5 } },
    });
    expect(result.errors).toEqual([]);
    expect(result.config.tuning.confidenceWeights).toEqual({
      share: 0.4,
      docs: 0.5,
      recency: 0.2,
      history: 0.2,
    });
  });

  it("is still invalid inside a list", () => {
    expect(runWith({ include: [null] }).errors[0]?.key).toBe("include[1]");
  });
});
