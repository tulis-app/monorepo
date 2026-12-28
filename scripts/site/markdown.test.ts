import { describe, expect, it } from "vitest";
import { headingAnchors, mapProse } from "./markdown.ts";

const upper = (markdown: string): string =>
  mapProse(markdown, (token) => token.value.toUpperCase());

describe("mapProse", () => {
  it.each([
    ["a fence", "```md\nkeep\n```"],
    ["a longer fence around a shorter one", "````md\n```\nkeep\n```\n````"],
    [
      "a quoted fence shown in a fence",
      "```md\n> ```\n> keep\n> ```\nkeep\n```",
    ],
    ["a fence indented in a list", "1. A\n\n   ```bash\n   keep\n   ```"],
    ["a tilde fence in a quote", "> ~~~\n> keep\n> ~~~"],
    ["an indented code block", "A\n\n    keep\n\n    keep"],
    ["an indented code block after a list", "- A\n\nB\n\n    keep"],
    ["a code span over two lines", "A `keep\nkeep` B"],
    ["a span holding a backtick", "A `` keep ` keep `` B"],
  ])("leaves %s as it is", (_, markdown) => {
    const changed = upper(markdown);
    expect(changed.match(/keep/g)).toEqual(markdown.match(/keep/g));
  });

  it("changes the text after code and after an unmatched backtick", () => {
    expect(upper("```\na\n```\nafter")).toBe("```\na\n```\nAFTER");
    expect(upper("- one ` mark\n- `code` after")).toBe(
      "- ONE ` MARK\n- `code` AFTER",
    );
    expect(upper("> ```\n> a\nafter the quote")).toBe(
      "> ```\n> a\nAFTER THE QUOTE",
    );
    expect(upper("```a``` on one line\nafter")).toBe(
      "```a``` ON ONE LINE\nAFTER",
    );
    expect(upper("- item\n\n    more of the item")).toBe(
      "- ITEM\n\n    MORE OF THE ITEM",
    );
  });
});

describe("headingAnchors", () => {
  it("gives the anchors GitHub gives", () => {
    const anchors = headingAnchors(
      [
        "# Left out",
        "## `tulis check <pages>`",
        '### No command "chek". Did you mean check?',
        "## [Linked](x.md) **words**",
        "## Twice",
        "## Twice",
        "```",
        "## In code",
        "```",
      ].join("\n"),
    );
    expect([...anchors]).toEqual([
      "tulis-check-pages",
      "no-command-chek-did-you-mean-check",
      "linked-words",
      "twice",
      "twice-1",
    ]);
  });
});
