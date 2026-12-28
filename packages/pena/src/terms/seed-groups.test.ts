import { readFileSync } from "node:fs";
import { MAX_VARIANTS_BYTES } from "../config/load-variants.js";
import type { VariantGroup } from "../config/variants-types.js";
import { prepareDoc } from "../prepare/prepare-doc.js";
import type * as FsPromises from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import {
  SeedListError,
  loadSeedGroups,
  parseSeedGroups,
} from "./seed-groups.js";
import { createTermMatcher } from "./term-matcher.js";
import { termKey } from "./term-key.js";
import { inflectedForms } from "./word-forms.js";

const PREFIX = "The built-in seed list is invalid: ";
const fixture = readFileSync(
  new URL("./fixtures/test-seeds.yaml", import.meta.url),
  "utf8",
);

function problem(text: string): string {
  try {
    parseSeedGroups(text);
  } catch (error) {
    if (error instanceof SeedListError) {
      return error.message;
    }
    throw error;
  }
  throw new Error("expected SeedListError");
}

function wordsOf(group: VariantGroup): string[] {
  return group.kind === "synonym"
    ? [...group.variants]
    : [group.noun, group.verb];
}

describe("loadSeedGroups", () => {
  it("loads a frozen list of exactly 1,000 groups", async () => {
    const groups = await loadSeedGroups();
    expect(Object.isFrozen(groups)).toBe(true);
    expect(groups).toHaveLength(1000);
    // The list is shared by every caller, so its word lists are frozen too.
    expect(
      groups.every((g) => g.kind !== "synonym" || Object.isFrozen(g.variants)),
    ).toBe(true);
  });

  it("reads the list once, shares it, and tries again after a failure", async () => {
    const real = await vi.importActual<typeof FsPromises>("node:fs/promises");
    const readFile = vi
      .fn(real.readFile)
      .mockRejectedValueOnce(new Error("disk busy"));
    vi.doMock("node:fs/promises", () => ({ ...real, readFile }));
    vi.resetModules();
    try {
      const fresh = await import("./seed-groups.js");
      await expect(fresh.loadSeedGroups()).rejects.toThrow("disk busy");
      const [first, second] = await Promise.all([
        fresh.loadSeedGroups(),
        fresh.loadSeedGroups(),
      ]);
      expect(second).toBe(first);
      expect(await fresh.loadSeedGroups()).toBe(first);
      expect(readFile).toHaveBeenCalledTimes(2);
    } finally {
      vi.doUnmock("node:fs/promises");
      vi.resetModules();
    }
  });

  it("gives every group source seed and a unique id", async () => {
    const groups = await loadSeedGroups();
    expect(groups.every((g) => g.source === "seed")).toBe(true);
    const ids = groups.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("keeps each word and its forms in one group only", async () => {
    const groups = await loadSeedGroups();
    const owner = new Map<string, string>();
    const clashes: string[] = [];
    for (const group of groups) {
      // "predefine" also matches "predefined", so another group can't have it.
      const forms = wordsOf(group).flatMap((word) => [
        word,
        ...inflectedForms(word),
      ]);
      for (const key of new Set(forms.map(termKey))) {
        const first = owner.get(key);
        if (first !== undefined) {
          clashes.push(`${key} in ${first} and ${group.id}`);
        }
        owner.set(key, group.id);
      }
    }
    expect(clashes).toEqual([]);
  });

  it("holds the login verb-noun group", async () => {
    const groups = await loadSeedGroups();
    const login = groups.find(
      (g) => g.kind === "verb-noun" && g.noun === "login",
    );
    expect(login).toMatchObject({
      kind: "verb-noun",
      noun: "login",
      verb: "log in",
    });
  });

  it("finds British spellings and three-word phrases", async () => {
    const groups = await loadSeedGroups();
    const matcher = createTermMatcher(
      groups.flatMap((group, index) =>
        group.kind === "synonym"
          ? group.variants.map((text) => ({ text, group: index }))
          : [],
      ),
    );
    const doc = prepareDoc(
      "The behavior and behaviour stay up-to-date and up to date.",
      "markdown",
    );
    if (doc.kind !== "prepared") {
      throw new Error("expected a prepared doc");
    }
    const sentence = doc.blocks[0]?.sentences[0];
    if (sentence === undefined) {
      throw new Error("expected a sentence");
    }
    const found = matcher
      .find(sentence, doc.parsed.source)
      .map((match) => [groups[match.group]?.id, match.value]);
    expect(found).toEqual([
      ["behavior", "behavior"],
      ["behavior", "behaviour"],
      ["up-to-date", "up-to-date"],
      ["up-to-date", "up to date"],
    ]);
  });
});

describe("parseSeedGroups", () => {
  it("returns the fixture groups in order with source seed", () => {
    const groups = parseSeedGroups(fixture);
    expect(groups.map((g) => g.id)).toEqual([
      "sign-in",
      "select",
      "for-example",
      "access-token",
      "login-form",
    ]);
    expect(groups.every((g) => g.source === "seed")).toBe(true);
    expect(groups[3]).toEqual({
      id: "access-token",
      kind: "synonym",
      variants: ["access token", "API token"],
      source: "seed",
    });
    expect(groups[4]).toEqual({
      id: "login-form",
      kind: "verb-noun",
      noun: "login",
      verb: "log in",
      source: "seed",
    });
    expect(Object.isFrozen(groups)).toBe(true);
    for (const group of groups) {
      expect(Object.isFrozen(group)).toBe(true);
    }
  });

  it("throws for bad YAML and keeps the cause", () => {
    let thrown: unknown;
    try {
      parseSeedGroups("groups: [");
    } catch (error) {
      thrown = error;
    }
    if (!(thrown instanceof SeedListError)) {
      throw new Error("expected SeedListError");
    }
    expect(thrown.name).toBe("SeedListError");
    expect(thrown.cause).toBeInstanceOf(Error);
    expect(thrown.message).toContain(PREFIX + "line 1: Not valid YAML");
  });

  const cases: [string, string][] = [
    [
      "a bad id",
      'version: 1\ngroups:\n  - id: Bad_Id\n    kind: synonym\n    variants: ["a", "b"]\n',
    ],
    [
      "an unknown key",
      'version: 1\nextra: 1\ngroups:\n  - id: ok\n    kind: synonym\n    variants: ["a", "b"]\n',
    ],
    ["a missing version", "groups: []\n"],
    ["version 2", "version: 2\ngroups: []\n"],
    [
      "a rejected entry",
      'version: 1\ngroups: []\nrejected:\n  - variants: ["a", "b"]\n',
    ],
    [
      "a disabled entry",
      "version: 1\ngroups:\n  - id: ok\n    enabled: false\n",
    ],
    [
      "source seed",
      'version: 1\ngroups:\n  - id: ok\n    kind: synonym\n    variants: ["a", "b"]\n    source: seed\n',
    ],
    [
      "source discovered",
      'version: 1\ngroups:\n  - id: ok\n    kind: synonym\n    variants: ["a", "b"]\n    source: discovered\n',
    ],
  ];
  it.each(cases)("throws for %s", (_name, text) => {
    expect(problem(text).startsWith(PREFIX)).toBe(true);
  });

  it("names the key and line of the first problem", () => {
    const message = problem(
      'version: 1\ngroups:\n  - id: Bad_Id\n    kind: synonym\n    variants: ["a", "b"]\n',
    );
    expect(message).toContain("groups[1].id");
    expect(message).toContain("line 3");
  });

  it.each([
    [
      "a group with a chosen term",
      'version: 1\ngroups:\n  - id: a\n    kind: synonym\n    variants: ["a", "b"]\n    preferred: "a"\n',
      "groups[1].preferred: line 6: ",
    ],
    [
      "a short form",
      'version: 1\ngroups:\n  - id: a\n    preferred: "a"\n',
      "groups[1].preferred: line 4: ",
    ],
  ])("refuses %s", (_name, text, where) => {
    expect(problem(text)).toBe(
      `${PREFIX}${where}The seed list can't choose a preferred term.`,
    );
  });

  it("refuses text larger than the team variants limit", () => {
    const text = `version: 1\ngroups: []\n# ${"x".repeat(MAX_VARIANTS_BYTES)}\n`;
    expect(problem(text)).toContain("larger than the limit");
  });

  it("adds the count of further problems", () => {
    const message = problem("version: 2\nextra: 1\ngroups: []\n");
    expect(message).toMatch(/ \(and 1 more\)$/);
  });
});
