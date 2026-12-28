import { describe, expect, it } from "vitest";
import {
  copyAddress,
  pageAddress,
  resolveLink,
  rewriteLinks,
} from "./links.ts";
import { makePage, memoryRepo } from "./test-repo.ts";

const repo = memoryRepo(
  {
    "docs/README.md": makePage("Home"),
    "docs/how-to/check.md": makePage("Check", "## One page\n"),
  },
  { "README.md": "## How often\n", LICENSE: "" },
  ["docs/images/panel.png"],
);
const from = "docs/how-to/check.md";

describe("resolveLink", () => {
  it.each([
    ["check.md#one-page", "page", from],
    ["#one-page", "page", from],
    ["../README.md", "page", "docs/README.md"],
    ["../../README.md#how-often", "file", "README.md"],
    ["../../LICENSE", "file", "LICENSE"],
    ["../images/panel.png", "picture", "docs/images/panel.png"],
  ])("finds where %s points", (link, kind, path) => {
    expect(resolveLink(from, link, repo)).toMatchObject({ kind, path });
  });

  it("gives a page its web address and the home page /academy/", () => {
    expect(pageAddress(from)).toBe("/academy/how-to/check/");
    expect(pageAddress("docs/README.md")).toBe("/academy/");
    expect(copyAddress("docs/README.md")).toBe(
      "https://tulis-app.com/academy/index.md",
    );
  });

  it.each([
    ["", "no address"],
    ["gone.md", "points nowhere"],
    ["check.md#gone", "heading that doesn't exist"],
    ["../../README.md#gone", "heading that doesn't exist"],
    ["../../../secret.md", "outside the repo"],
    ["%2e%2e/%2e%2e/%2e%2e/secret.md", "outside the repo"],
    ["/etc/passwd", "relative path"],
    ["..%5C..%5Csecret.md", "relative path"],
    ["javascript:alert(1)", "doesn't allow"],
    ["%zz.md", "valid address"],
  ])("stops at %s", (link, why) => {
    expect(() => resolveLink(from, link, repo)).toThrow(why);
  });
});

describe("rewriteLinks", () => {
  it("changes links and definitions, but none inside code", () => {
    const markdown =
      "[`a`](x.md) ![p](<y.png>) `[b](c.md)`\n\n[d]: z.md\n\n```\n[e](f.md)\n```";
    expect(rewriteLinks(markdown, (link) => `new/${link}`)).toBe(
      "[`a`](new/x.md) ![p](new/y.png) `[b](c.md)`\n\n[d]: new/z.md\n\n```\n[e](f.md)\n```",
    );
  });
});
