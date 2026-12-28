import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readRepo } from "./read-pages.ts";
import { makePage } from "./test-repo.ts";
import { writeSite } from "./write-site.ts";

const folders: string[] = [];

function tempFolder(): string {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "tulis-site-")));
  folders.push(folder);
  return folder;
}

function write(root: string, path: string, content: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

function makeRepo(): string {
  const root = tempFolder();
  write(root, "docs/README.md", makePage("Home").replaceAll("\n", "\r\n"));
  write(root, "docs/images/p.png", "picture");
  return root;
}

afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

describe("writeSite", () => {
  it("clears old generated files and keeps the hand-written ones", () => {
    const root = makeRepo();
    write(root, "site/src/content/docs/academy/gone.md", "old");
    write(root, "site/public/academy/gone.md", "old");
    write(root, "site/src/content/docs/index.md", "mine");
    write(root, "site/public/favicon.svg", "mine");
    write(root, "docs/images/.DS_Store", "not a picture");
    writeSite(root);

    const has = (path: string): boolean => existsSync(join(root, path));
    expect(has("site/src/content/docs/academy/gone.md")).toBe(false);
    expect(has("site/public/academy/gone.md")).toBe(false);
    expect(has("site/src/content/docs/index.md")).toBe(true);
    expect(has("site/public/favicon.svg")).toBe(true);
    expect(has("site/src/content/docs/academy/images/p.png")).toBe(true);
    expect(has("site/public/academy/images/.DS_Store")).toBe(false);
    // A Windows checkout's line endings don't reach the website.
    expect(
      readFileSync(join(root, "site/public/academy/index.md"), "utf8"),
    ).not.toContain("\r");
  });

  it("deletes and writes nothing through a linked folder", () => {
    const root = makeRepo();
    const elsewhere = tempFolder();
    write(elsewhere, "content/docs/academy/keep.md", "keep");
    mkdirSync(join(root, "site"));
    symlinkSync(elsewhere, join(root, "site/src"), "junction");

    expect(() => writeSite(root)).toThrow("goes through a link");
    expect(existsSync(join(elsewhere, "content/docs/academy/keep.md"))).toBe(
      true,
    );
  });
});

describe("readRepo", () => {
  it("reads nothing outside the repo, even through a link", () => {
    const root = makeRepo();
    const elsewhere = tempFolder();
    write(elsewhere, "secret.md", "secret");
    symlinkSync(elsewhere, join(root, "out"), "junction");
    symlinkSync(elsewhere, join(root, "docs/linked.md"), "junction");

    const repo = readRepo(root);
    expect(repo.readFile("out/secret.md")).toBeUndefined();
    expect([...repo.pages.keys()]).toEqual(["docs/README.md"]);
  });
});
