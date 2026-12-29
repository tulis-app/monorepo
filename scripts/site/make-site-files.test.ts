import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { makeSiteFiles } from "./make-site-files.ts";
import { readRepo } from "./read-pages.ts";
import { makePage, memoryRepo } from "./test-repo.ts";

const home = makePage(
  "Home",
  [
    "Read [the story](learn/story.md).",
    "",
    "## Start here",
    "- [B](learn/b.md)",
    "## Learn",
    "- [B](learn/b.md)",
    "- [A](learn/a.md)",
    "## How-to guides",
    "### Write",
    "- [Z](how-to/z.md)",
    "## Reference",
  ].join("\n"),
);
const pages = {
  "docs/README.md": home,
  "docs/how-to/z.md": makePage("Z"),
  "docs/learn/a.md": makePage("A"),
  "docs/learn/b.md": makePage("B"),
  "docs/learn/story.md": makePage("Story"),
};

describe("makeSiteFiles", () => {
  it("orders the sidebar and llms.txt as the home page lists the pages", () => {
    const { files } = makeSiteFiles(memoryRepo(pages));
    expect(
      JSON.parse(files.get("site/src/generated/sidebar.json") ?? ""),
    ).toEqual([
      { slug: "academy", label: "Academy home" },
      {
        label: "Learn",
        items: ["b", "a", "story"].map((name) => ({
          slug: `academy/learn/${name}`,
        })),
      },
      {
        label: "How-to guides",
        items: [{ label: "Write", items: [{ slug: "academy/how-to/z" }] }],
      },
      { label: "Reference", items: [] },
    ]);
    const llms = files.get("site/public/llms.txt") ?? "";
    expect([...llms.matchAll(/academy\/(.+?)\.md/g)].map((m) => m[1])).toEqual([
      "index",
      "learn/b",
      "learn/a",
      "learn/story",
      "how-to/z",
    ]);
    expect(llms).toMatch(/^# Tulis\n\n> /);
    expect(llms).toContain(
      "- [B](https://tulis-app.com/academy/learn/b.md): About B.",
    );
    expect(files.get("site/public/llms-full.txt")).toContain(
      "# B\n\nSource: https://tulis-app.com/academy/learn/b/\n",
    );
    expect(files.get("site/public/academy/learn/b.md")).toMatch(/^# B\n/);
  });

  it("names the licences once in every file for AI tools", () => {
    const { files } = makeSiteFiles(memoryRepo(pages));
    const forTools = [...files].filter(([path]) =>
      path.startsWith("site/public/"),
    );
    expect(forTools).toHaveLength(7);
    for (const [path, text] of forTools) {
      expect(text.split("\n## Licences\n"), path).toHaveLength(2);
      for (const licence of ["docs/LICENSE", "LICENSE", "site/LICENSE"]) {
        expect(text, path).toContain(`/blob/main/${licence})`);
      }
    }
    expect(files.get("site/public/llms-full.txt")).toMatch(
      /^# About this file\n\n## Licences\n/,
    );
  });

  it("stops at a page the home page doesn't link to", () => {
    const repo = memoryRepo({ ...pages, "docs/learn/c.md": makePage("C") });
    expect(() => makeSiteFiles(repo)).toThrow("docs/learn/c.md: list this");
  });

  it.each(["Up", "index"])("stops at a page named %s", (name) => {
    const path = `docs/learn/${name}.md`;
    const repo = memoryRepo({ ...pages, [path]: makePage(name) });
    expect(() => makeSiteFiles(repo)).toThrow(`${path}: name pages with`);
  });

  it("makes every page of the real docs, listed in both llms files", () => {
    const repo = readRepo(fileURLToPath(new URL("../..", import.meta.url)));
    const { files } = makeSiteFiles(repo);
    const llms = files.get("site/public/llms.txt") ?? "";
    const full = files.get("site/public/llms-full.txt") ?? "";
    expect(repo.pages.size).toBeGreaterThan(20);
    for (const path of repo.pages.keys()) {
      const name = path === "docs/README.md" ? "index" : path.slice(5, -3);
      const address = name === "index" ? "" : `${name}/`;
      expect(files.has(`site/src/content/docs/academy/${name}.md`)).toBe(true);
      expect(llms).toContain(`/academy/${name}.md)`);
      expect(full).toContain(
        `Source: https://tulis-app.com/academy/${address}\n`,
      );
    }
  });
});
