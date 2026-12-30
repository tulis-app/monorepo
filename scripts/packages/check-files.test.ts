import { describe, expect, it } from "vitest";
import { findFileProblems } from "./check-files.ts";
import type { TarEntry } from "./tarball.ts";

const license = Buffer.from("the licence");

function file(path: string, content = Buffer.from("")): TarEntry {
  return { path: `package/${path}`, kind: "file", content };
}

const good: readonly TarEntry[] = [
  file("package.json"),
  file("README.md"),
  file("LICENSE", license),
  file("seeds/variants.yaml"),
  file("dist/git/run.js"),
  file("dist/git/run.d.ts"),
];

function problems(entries: readonly TarEntry[]): string[] {
  return findFileProblems({
    entries,
    license,
    extras: ["seeds/variants.yaml"],
    // The tests and helpers among the sources need no built files.
    sources: [
      "git/run.ts",
      "git/run.test.ts",
      "test-support/repo.ts",
      "rule-test-support.ts",
      "git/fixtures/page.md",
    ],
  });
}

function without(path: string): TarEntry[] {
  return good.filter((entry) => entry.path !== `package/${path}`);
}

describe("findFileProblems", () => {
  it("accepts the built files of the code, and nothing for its tests", () => {
    expect(problems(good)).toEqual([]);
  });

  it.each([
    ["dist/git/run.test.js", "is a test or test helper file"],
    ["dist/test-support/repo.d.ts", "is a test or test helper file"],
    ["dist/rule-test-support.js", "is a test or test helper file"],
    ["dist/git/run.js.map", "is a source map"],
    ["src/git/run.ts", "does not belong in a package"],
    ["dist/git/old.js", "has no matching source file"],
  ])("refuses %s", (path, why) => {
    expect(problems([...good, file(path)])).toEqual([`${path} ${why}`]);
  });

  it.each(["dist/git/run.js", "dist/git/run.d.ts", "seeds/variants.yaml"])(
    "misses %s when it is not packed",
    (path) => {
      expect(problems(without(path))).toEqual([`${path} is missing`]);
    },
  );

  it("refuses a licence that differs from the root one", () => {
    const changed = [...without("LICENSE"), file("LICENSE")];
    expect(problems(changed)).toEqual([
      "LICENSE differs from the LICENSE at the root",
    ]);
  });

  it("refuses a link, even under a wanted name", () => {
    const link: TarEntry = { ...file("dist/git/run.js"), kind: "link" };
    expect(problems([...without("dist/git/run.js"), link])).toEqual([
      "dist/git/run.js is not a plain file",
    ]);
  });

  it("refuses the same file twice", () => {
    expect(problems([...good, file("README.md")])).toEqual([
      "README.md is in the tarball twice",
    ]);
  });

  it.each([
    "package/../outside.js",
    "/package/dist/git/run.js",
    "other/dist/git/run.js",
    "package/dist\\..\\run.js",
    "package/C:/run.js",
  ])("refuses the unsafe path %s", (path) => {
    const entry: TarEntry = { ...file(""), path };
    expect(problems([...good, entry])).toEqual([`${path} is an unsafe path`]);
  });

  it("refuses control characters, and doesn't print them", () => {
    const escape = String.fromCodePoint(0x1b);
    expect(problems([...good, file(`dist/${escape}[31m.js`)])).toEqual([
      "package/dist/?[31m.js is an unsafe path",
    ]);
  });
});
