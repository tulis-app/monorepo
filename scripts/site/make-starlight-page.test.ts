import { describe, expect, it } from "vitest";
import {
  makeAsides,
  makeCopyBody,
  makeStarlightPage,
  parsePage,
  removeIgnoreComments,
} from "./make-starlight-page.ts";
import { makePage, memoryRepo } from "./test-repo.ts";

const path = "docs/how-to/check.md";
const source = makePage(
  'Check `a` "page" \\*',
  [
    "[Home](../README.md) [Here](#more) [Licence](../LICENSE) ![P](../images/p.png)",
    "",
    "> [!NOTE]",
    "> Read this.",
    "",
    "## More",
  ].join("\n"),
);
const repo = memoryRepo(
  { "docs/README.md": makePage("Home"), [path]: source },
  { "docs/LICENSE": "" },
  ["docs/images/p.png"],
);

describe("a page for the website", () => {
  it("takes its title from the # line, safely quoted, and removes the line", () => {
    const page = makeStarlightPage(path, parsePage(path, source), repo);
    expect(page).toContain('title: "Check a \\"page\\" *"\n');
    expect(page).toContain(
      'description: "About Check `a` \\"page\\" \\\\*."\n',
    );
    expect(page).not.toContain("# Check");
  });

  it("refuses a page with no title", () => {
    expect(() => parsePage(path, "---\ndescription: a\n---\ntext")).toThrow(
      path,
    );
  });

  it("points its links at the website and GitHub", () => {
    const page = makeStarlightPage(path, parsePage(path, source), repo);
    expect(page).toContain(
      "[Home](/academy/) [Here](#more) [Licence](https://github.com/tulis-app/monorepo/blob/main/docs/LICENSE) ![P](../images/p.png)",
    );
  });

  it("refuses raw HTML, but not comments, addresses or tags in code", () => {
    const make = (body: string): string =>
      makeStarlightPage(path, parsePage(path, makePage("A", body)), repo);
    const fine = "<!-- a --> <https://a.example> 1 < 2 `<b>`\n\n```\n<b>\n```";
    expect(make(fine)).toContain(fine);
    expect(() => make(`${fine}\n\nA <img src=x>`)).toThrow(
      `${path}: raw HTML isn't allowed, and this page has "<img"`,
    );
  });

  it("has a copy with full web addresses and GitHub's notes", () => {
    const copy = makeCopyBody(path, parsePage(path, source), repo);
    expect(copy).toContain(
      "[Home](https://tulis-app.com/academy/index.md) [Here](https://tulis-app.com/academy/how-to/check.md#more)",
    );
    expect(copy).toContain("![P](https://tulis-app.com/academy/images/p.png)");
    expect(copy).toContain("> [!NOTE]\n> Read this.");
  });
});

describe("makeAsides", () => {
  it("turns each kind of note into an aside with GitHub's label", () => {
    const notes = ["NOTE", "TIP", "IMPORTANT", "WARNING"]
      .map((kind) => `> [!${kind}]\n> Text.`)
      .join("\n\n");
    expect(makeAsides(path, notes)).toBe(
      ["note[Note]", "tip[Tip]", "caution[Important]", "danger[Warning]"]
        .map((aside) => `:::${aside}\nText.\n:::`)
        .join("\n\n"),
    );
  });

  it("keeps the indent and code of a note in a list, and leaves notes in code", () => {
    expect(
      makeAsides(path, "   > [!NOTE]\n   > ```\n   > > a\n   > ```\nafter"),
    ).toBe("   :::note[Note]\n   ```\n   > a\n   ```\n   :::\nafter");
    const fenced = "```md\n> [!NOTE]\n> Text.\n```";
    expect(makeAsides(path, fenced)).toBe(fenced);
  });

  it.each([
    ["an unknown kind", "> [!CAUTION]\n> Text."],
    ["a note on a list item's own line", "- > [!NOTE]\n  > Text."],
    ["a note with a title of its own", "> [!NOTE] Title\n> Text."],
  ])("stops at %s, but not in code", (_, note) => {
    expect(() => makeAsides(path, note)).toThrow(
      `${path}: the website can't show the note "[!`,
    );
    const fenced = `\`\`\`md\n${note}\n\`\`\``;
    expect(makeAsides(path, fenced)).toBe(fenced);
  });
});

describe("removeIgnoreComments", () => {
  it("removes the comments and their lines, but not the examples in code", () => {
    const code = "`<!-- tulis-ignore -->`\n\n```\n<!-- tulis-ignore -->\n```";
    expect(
      removeIgnoreComments(
        `a\n<!-- tulis-ignore x: \`y\` -->\nb <!-- tulis-ignore -->\n<!-- other -->\n${code}`,
      ),
    ).toBe(`a\nb \n<!-- other -->\n${code}`);
  });
});
