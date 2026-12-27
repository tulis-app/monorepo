import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { editPage, pathInside, pickPages } from "./doc-pages.ts";

describe("pathInside", () => {
  const root = resolve("some", "repo");

  it("gives the full path of a doc in the repo", () => {
    expect(pathInside(root, "docs/a.md")).toBe(join(root, "docs", "a.md"));
  });

  it.each(["../a.md", "docs/../../a.md", "../repo-notes/a.md", "."])(
    "refuses %s",
    (path) => {
      expect(() => pathInside(root, path)).toThrow("leaves the repo folder");
    },
  );
});

describe("editPage", () => {
  it("adds the sentence to every 15th line that starts with a capital", () => {
    const lines = Array.from({ length: 45 }, () => "Text.");
    lines[25] = "- A list item.";
    const edited = editPage(lines.join("\n")).split("\n");
    const changed = edited.flatMap((line, n) => (line === lines[n] ? [] : [n]));
    expect(changed).toEqual([10, 40]);
    expect(edited[10]).toBe("Text. Please login to the web site.");
  });
});

describe("findPages", () => {
  it("throws at the end when there are too few pages", async () => {
    const git = (args: readonly string[]) =>
      Promise.resolve(
        args[0] === "ls-tree" ? "100644 blob a1\tdocs/a.md\0" : "One.\nTwo.\n",
      );
    const size = { minLines: 2, maxLines: 2 };
    expect(await pickPages(git, ".", "docs", 1, size)).toHaveLength(1);
    await expect(pickPages(git, ".", "docs", 2, size)).rejects.toThrow(
      "Only 1 pages of the wanted size, 2 needed",
    );
  });
});
