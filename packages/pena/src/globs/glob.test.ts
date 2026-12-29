import { describe, expect, it } from "vitest";
import { DEFAULT_EXCLUDES } from "../config/config-defaults.js";
import { GlobError, compileGlob, findGlobProblem } from "./glob.js";

const ACCENT = String.fromCodePoint(0xe9);
const EMOJI = String.fromCodePoint(0x1f600);
const LAST_BMP = String.fromCodePoint(0xffff);

const CASES: readonly (readonly [string, string, boolean])[] = [
  // `**` as a whole segment: before "/", after "/" at the end, and alone.
  ["**/*.md", "a.md", true],
  ["**/*.md", "x/y/a.md", true],
  // Names that start with a dot are ordinary names.
  ["**/*.md", ".hidden/.a.md", true],
  ["a/**/b", "a/xb", false],
  ["a/**/b", "ab", false],
  ["docs/**", "docs", true],
  ["docs/**", "docs/", true],
  ["docs/**", "docs/x/y.md", true],
  ["docs/**", "docsx", false],
  ["**/a/**", "x/ab/y", false],
  ["**", "a/b/c", true],
  ["**", "", false],
  // `**` that is not a whole segment, and a longer run, act as one star.
  ["**a", "xa", true],
  ["**a", "x/a", false],
  ["a**/b", "ax/b", true],
  ["a**/b", "ax/y/b", false],
  ["***/a", "x/a", true],
  ["***/a", "x/y/a", false],
  // `*` and `?` stay inside one segment.
  ["*.md", ".md", true],
  ["docs/*", "docs/a/b", false],
  ["?.md", "a.md", true],
  ["?.md", "/.md", false],
  ["a?c", `a${ACCENT}c`, true],
  ["a?c", `a${EMOJI}c`, true],
  ["a?c", `a${LAST_BMP}c`, true],
  [`${EMOJI}?`, `${EMOJI}a`, true],
  // The whole path must match, with the same case. A folder name alone does
  // not match what is inside the folder.
  ["docs", "docs/a.md", false],
  ["docs/", "docs/a.md", false],
  ["**/*.md", "a.mdx", false],
  ["a.md", "A.md", false],
  // Classes.
  ["[abc].md", "b.md", true],
  ["a[bc]", "aa", false],
  ["[!abc].md", "d.md", true],
  ["[^abc].md", "a.md", false],
  ["[!a].md", "/.md", false],
  ["[a-c]", "a", true],
  ["[a-c]", "c", true],
  ["[a-c]", "d", false],
  ["[!a-c]", "b", false],
  ["[a-cx-z_]", "y", true],
  ["[a-cx-z_]", "_", true],
  ["[abc].md", "B.md", false],
  ["[a-]x", "-x", true],
  ["[]a].md", "].md", true],
  ["[!]a].md", "b.md", true],
  ["[^]a].md", "b.md", true],
  ["x/[a/b].md", "x/[a/b].md", true],
  ["[abc.md", "[abc.md", true],
  // Braces.
  ["{docs,content/en}/**/*.md", "content/en/x/a.md", true],
  ["a/{b,c/d}/e", "a/c/d/e", true],
  ["a{b,{c,d}}e", "ade", true],
  ["{,x/}a.md", "a.md", true],
  ["{,x/}a.md", "x/a.md", true],
  ["{a,{b}}", "a", true],
  ["{a,{b}}", "{b}", true],
  ["{abc}.md", "{abc}.md", true],
  ["{a,b.md", "{a,b.md", true],
  // A `,` or `}` inside a class does not count for the braces around it.
  ["{a,[,}]}", "}", true],
  // `**` inside braces is a whole segment only where the braces start one.
  ["a/{**,x}", "a/b/c", true],
  ["a/{**,x}y", "a/z/wy", false],
  ["{**/a,b}", "a", true],
  ["a{**/x,y}", "ax", false],
];

describe("compileGlob matching", () => {
  it.each(CASES)("%s against %j is %s", (glob, path, expected) => {
    expect(compileGlob(glob).matches(path)).toBe(expected);
  });

  it("returns a frozen object with the pattern text, usable many times", () => {
    const glob = compileGlob("docs/**/*.md");
    expect(glob.glob).toBe("docs/**/*.md");
    expect(Object.isFrozen(glob)).toBe(true);
    expect(glob.matches("docs/a.md")).toBe(true);
    expect(glob.matches("other/a.md")).toBe(false);
    expect(glob.matches("docs/a.md")).toBe(true);
  });
});

describe("base", () => {
  it.each([
    ["content/en/docs/**/x/*.md", "content/en/docs/"],
    ["docs/guide.md", "docs/"],
    ["docs/**", "docs/"],
    ["a/b/c?/x.md", "a/b/"],
    ["docs/*/x.md", "docs/"],
    ["docs/{a,b}/x.md", "docs/"],
    ["docs/[ab]/x.md", "docs/"],
    ["**/*.md", ""],
    ["guide.md", ""],
  ])("%s has base %j", (glob, base) => {
    expect(compileGlob(glob).base).toBe(base);
  });
});

describe("unsupported syntax", () => {
  it.each([
    ["a/*(a|b)", "extended-pattern"],
    ["**(a)", "extended-pattern"],
    ["a/?(b)", "extended-pattern"],
    ["a/+(b|c).md", "extended-pattern"],
    ["@(a|b).md", "extended-pattern"],
    ["a!(b).md", "extended-pattern"],
    ["{x,+(a)}", "extended-pattern"],
    ["[[:alpha:]].md", "posix-class"],
    ["[!a[:digit:]]", "posix-class"],
    ["[z-a].md", "reversed-range"],
    ["[!a9-0]", "reversed-range"],
  ])("%s is a %s problem", (glob, problem) => {
    expect(findGlobProblem(glob)).toBe(problem);
  });

  it.each(["!", "a@b", "[+(]", "[a-a]", "[:a]", "[a:]", "[z-a"])(
    "%s is supported",
    (glob) => {
      expect(findGlobProblem(glob)).toBeUndefined();
    },
  );

  it("throws a GlobError that does not hold the pattern", () => {
    expect(() => compileGlob("secret/+(a)")).toThrow(GlobError);
    expect(() => compileGlob("secret/+(a)")).toThrow(
      expect.objectContaining({
        name: "GlobError",
        message: expect.not.stringContaining("secret") as unknown,
      }) as Error,
    );
  });
});

describe("DEFAULT_EXCLUDES", () => {
  it("excludes translations, hidden folders and READMEs, not ci or ee", () => {
    const globs = DEFAULT_EXCLUDES.map((glob) => compileGlob(glob));
    const kept = [
      "content/ja/docs/a.md",
      "doc-locale/ja-jp/a.md",
      "content/zh-hans/a.md",
      ".github/a.md",
      "x/README.md",
      "doc/ci/a.md",
      "doc/ee/a.md",
      "content/en/a.md",
    ].filter((path) => !globs.some((glob) => glob.matches(path)));
    expect(kept).toEqual(["doc/ci/a.md", "doc/ee/a.md", "content/en/a.md"]);
  });
});
