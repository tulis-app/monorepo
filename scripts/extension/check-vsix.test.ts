import { describe, expect, it } from "vitest";
import { findVsixProblems } from "./check-vsix.ts";
import type { VsixEntry } from "./vsix.ts";

const manifest = {
  publisher: "tulis-app",
  name: "tulis",
  version: "1.0.0",
  icon: "media/icon.png",
};

function entry(path: string, content = ""): VsixEntry {
  return { path, content: Buffer.from(content) };
}

const good: readonly VsixEntry[] = [
  entry("[Content_Types].xml"),
  entry(
    "extension.vsixmanifest",
    '<Identity Language="en-US" Id="tulis" Version="1.0.0" Publisher="tulis-app" />',
  ),
  entry("extension/package.json", JSON.stringify(manifest)),
  entry("extension/readme.md"),
  entry("extension/LICENSE.txt", "the licence"),
  entry("extension/media/icon.png"),
  entry("extension/media/tulis.svg"),
  entry("extension/dist/third-party-licenses.txt"),
  entry("extension/dist/seeds/variants.yaml"),
  entry("extension/dist/bundle/extension.js"),
];

/** `made` is what the files were made from: by default, the packed ones. */
function problems(
  entries: readonly VsixEntry[],
  localFolders: readonly string[] = [],
  made: readonly VsixEntry[] = good,
): string[] {
  return findVsixProblems({
    entries,
    sources: new Map(
      made
        .filter(({ path }) => path.startsWith("extension/"))
        .map(({ path, content }) => [path, content]),
    ),
    localFolders,
  });
}

function replaced(path: string, content: string): VsixEntry[] {
  return good.map((e) => (e.path === path ? entry(path, content) : e));
}

describe("findVsixProblems", () => {
  it("accepts exactly the wanted files", () => {
    expect(problems(good)).toEqual([]);
  });

  it("refuses one file more and one file less", () => {
    expect(problems([...good, entry("extension/notes.md")])).toEqual([
      "extension/notes.md does not belong in it",
    ]);
    expect(problems(good.slice(0, -1))).toEqual([
      "extension/dist/bundle/extension.js is missing",
    ]);
  });

  it.each([
    ["/Users/sam/tulis", "// /Users/sam/tulis/a.ts"],
    ["C:\\Users\\sam", '"c:\\\\users\\\\sam\\\\a.ts"'],
    ["C:\\Users\\sam", "file:///C:/Users/sam/a.ts"],
  ])("finds the folder %s of this computer", (folder, text) => {
    const entries = replaced("extension/dist/bundle/extension.js", text);
    expect(problems(entries, [folder], entries)).toEqual([
      "extension/dist/bundle/extension.js names a folder of this computer",
    ]);
  });

  it.each([
    ["//# sourceMappingURL=data:x", "holds a source map"],
    ["// packages/pena/src/a.test.ts", "holds test code"],
  ])("refuses a file with %s in it", (line, why) => {
    const path = "extension/dist/bundle/extension.js";
    const entries = replaced(path, `a();\n${line}\n`);
    expect(problems(entries, [], entries)).toEqual([`${path} ${why}`]);
  });

  it("refuses source maps and tests, even when the build made them", () => {
    const entries = [
      ...good,
      entry("extension/dist/bundle/a.js.map"),
      entry("extension/dist/bundle/a.test.js"),
    ];
    expect(problems(entries, [], entries)).toEqual([
      "extension/dist/bundle/a.js.map is a source map",
      "extension/dist/bundle/a.test.js is a test file",
    ]);
  });

  it("refuses a file that differs from the one it was made from", () => {
    expect(problems(replaced("extension/LICENSE.txt", "other"))).toEqual([
      "extension/LICENSE.txt differs from the file it was made from",
    ]);
  });

  it("refuses a shop listing for another version", () => {
    const listing =
      '<Identity Id="tulis" Version="1.0.1" Publisher="tulis-app" />';
    expect(problems(replaced("extension.vsixmanifest", listing))).toEqual([
      "extension.vsixmanifest names another extension or version",
    ]);
  });

  it("refuses a manifest that is not ready", () => {
    const changed = JSON.stringify({
      publisher: "someone",
      name: "other",
      version: "0.0.0",
      scripts: {},
      dependencies: {},
    });
    const entries = replaced("extension/package.json", changed);
    expect(problems(entries, [], entries)).toEqual([
      "extension.vsixmanifest names another extension or version",
      "the publisher is not tulis-app",
      "the name is not tulis",
      "the version is still 0.0.0",
      "package.json has scripts",
      "package.json has dependencies",
      "package.json does not name media/icon.png as the icon",
    ]);
  });
});
