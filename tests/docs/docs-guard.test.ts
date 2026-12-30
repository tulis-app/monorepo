// Fails when the product gains something the docs don't mention, or a page
// breaks. Each test also shows its rule failing on a small sample.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_CONFIG,
  knownCheckNames,
  type VariantGroup,
} from "@tulis-app/pena";
import { describe, expect, it } from "vitest";
import {
  findMissingChecks,
  findMissingCode,
  findMissingCommands,
  findMissingExtensionNames,
  findMissingKeys,
  type Contributions,
} from "./find-missing-names.js";
import {
  findBrokenLinks,
  findForbiddenWords,
  findPageShapeProblems,
  findUnusedPictures,
} from "./find-page-problems.js";
import type { Page } from "./markdown.js";
import { readKeyLists, readProgram, readStringUnion } from "./read-product.js";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const SKIPPED = new Set([".git", ".cache", "node_modules", "dist"]);

function read(path: string): string {
  return readFileSync(join(repoRoot, path), "utf8");
}

function page(path: string): Page {
  return { path, text: read(path) };
}

/** Files and folders under `folder`, with forward slashes on every system. */
function list(folder: string): string[] {
  return readdirSync(join(repoRoot, folder), { withFileTypes: true })
    .filter((entry) => !SKIPPED.has(entry.name))
    .flatMap((entry) => {
      const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
      return entry.isDirectory() ? [path, ...list(path)] : [path];
    });
}

const files = list("");
const docs = files
  .filter((path) => path.startsWith("docs/") && path.endsWith(".md"))
  .map(page);
// The pages at the top of the repo, which docs pages link to.
const allPages = [
  ...docs,
  ...files
    .filter((path) => !path.includes("/") && path.endsWith(".md"))
    .map(page),
];
const sample = (text: string, path = "docs/a.md"): Page => ({ path, text });

describe("Tulis Academy", () => {
  it("has every command and option of the command line", async () => {
    const program = await readProgram();
    const reference = page("docs/reference/commands.md");
    expect(findMissingCommands(program, reference)).toEqual([]);

    // A longer option or command name does not stand in for a shorter one.
    const longer = sample(
      reference.text
        .replaceAll("`--write`", "`--written`")
        .replaceAll("`github`", "`gitlab`")
        .replaceAll("`tulis variants`", "`tulis variants list`"),
    );
    expect(findMissingCommands(program, longer)).toEqual([
      "docs/a.md is missing the --format value `github` of `tulis check`. Add it under the heading for that command.",
      "docs/a.md is missing the option `--write` of `tulis fix`. Add it under the heading for that command.",
      "docs/a.md is missing the command `tulis variants`. Add a section for it.",
    ]);
  });

  it("has every key of config.yaml and variants.yaml", () => {
    const keysOf = (file: string) => {
      const path = `packages/pena/src/config/${file}`;
      return readKeyLists(path, read(path));
    };
    const config = keysOf("check-config.ts");
    // The key lists must hold every default, or they are not the whole truth.
    expect(config.get("TOP_KEYS")).toEqual(
      expect.arrayContaining(Object.keys(DEFAULT_CONFIG)),
    );
    expect(findMissingKeys(config, page("docs/reference/settings.md"))).toEqual(
      [],
    );
    const groups = keysOf("check-variants.ts");
    expect([...groups.keys()]).toContain("GROUP_KEYS");
    expect(
      findMissingKeys(groups, page("docs/reference/word-groups.md")),
    ).toEqual([]);

    expect(() => readKeyLists("a.ts", "const A_KEYS = more(['a']);")).toThrow(
      "A_KEYS is not a plain list",
    );

    const lists = new Map([
      ["RULE_KEYS", ["include"]],
      ["NEW_KEYS", ["x"]],
    ]);
    expect(findMissingKeys(lists, sample("`include`"))).toEqual([
      "docs/a.md is missing the key `include` (in a rule). Add a row.",
      "The engine has a new list of keys, NEW_KEYS. Say in tests/docs/find-missing-names.ts how docs/a.md writes them.",
    ]);
  });

  it("has every built-in check ID", () => {
    // A word group's checks follow a pattern, so stand-ins are enough. The type
    // asks for each kind, so a new kind fails `pnpm typecheck` until it is here.
    const id = "<group>";
    const source = "seed";
    const standIns: Record<VariantGroup["kind"], readonly VariantGroup[]> = {
      synonym: [
        { id, source, kind: "synonym", variants: ["a", "b"] },
        { id, source, kind: "synonym", variants: ["a-b", "a b"] },
      ],
      "verb-noun": [{ id, source, kind: "verb-noun", noun: "a", verb: "b" }],
    };
    const checks = knownCheckNames(Object.values(standIns).flat());
    expect(checks).toContain("term.<group>.verb");
    expect(findMissingChecks(checks, page("docs/reference/checks.md"))).toEqual(
      [],
    );
    expect(
      findMissingChecks(
        ["ui.format", "code.lang-name.go"],
        sample("`ui.format-x` `code.lang-name.<language>` `golang`"),
      ),
    ).toEqual([
      "docs/a.md is missing the check `ui.format`. Add it.",
      "docs/a.md is missing the language `go`. Add it.",
    ]);
  });

  it("has every command and setting of the VS Code extension", () => {
    const manifest = JSON.parse(read("packages/vscode/package.json")) as {
      contributes: Contributions;
    };
    expect(manifest.contributes.commands.length).toBeGreaterThan(0);
    expect(
      findMissingExtensionNames(
        manifest.contributes,
        page("docs/reference/vs-code.md"),
      ),
    ).toEqual([]);
    expect(
      findMissingExtensionNames(
        {
          commands: [{ category: "Tulis", title: "Validate" }],
          configuration: { properties: { "tulis.validate": {} } },
        },
        sample("**Tulis: Validate All** `tulis.validateAll`"),
      ),
    ).toEqual([
      "docs/a.md is missing the command **Tulis: Validate**. Add it to the commands table.",
      "docs/a.md is missing the setting `tulis.validate`. Add it.",
    ]);
  });

  it("has every error code", () => {
    const path = "packages/cli/src/error-code.ts";
    const codes = readStringUnion(path, read(path), "ErrorCode");
    expect(codes).toContain("unexpected");
    expect(
      findMissingCode(
        codes,
        "error code",
        page("docs/reference/exit-and-error-codes.md"),
      ),
    ).toEqual([]);
    expect(
      findMissingCode(["usage"], "error code", sample("usage `usages`")),
    ).toEqual(["docs/a.md is missing the error code `usage`. Add it."]);
    expect(() => readStringUnion("a.ts", "type E = 'a' | Other;", "E")).toThrow(
      "not a plain string",
    );
  });

  it("has no broken link, picture or anchor", () => {
    expect(docs.length).toBeGreaterThan(0);
    expect(findBrokenLinks(allPages, new Set(files))).toEqual([]);
    const bad = sample(
      [
        "# Big title",
        "[ok](#big-title) [ok](B.md) [web](https://example.com/x.md)",
        "[case](b.md) [anchor](B.md#nope) ![gone](images/x.png)",
        "```md",
        "[in code](nowhere.md)",
        "```",
        "- ```md",
        "  [in code](nowhere.md)",
        "  ```",
        "```inline``` code does not open a block.",
        "[name]: gone.md",
        '<img src="images/y.png" alt="Y">',
      ].join("\r\n"),
    );
    const other = sample("# B", "docs/B.md");
    expect(
      findBrokenLinks([bad, other], new Set(["docs/a.md", "docs/B.md"])),
    ).toEqual([
      "docs/a.md:3 links to b.md, which does not exist. Fix the link.",
      "docs/a.md:3 links to #nope, but docs/B.md has no such heading. Fix the link.",
      "docs/a.md:3 links to images/x.png, which does not exist. Fix the link.",
      "docs/a.md:11 links to gone.md, which does not exist. Fix the link.",
      "docs/a.md:12 links to images/y.png, which does not exist. Fix the link.",
    ]);
  });

  it("has pages of one shape, all linked, with every picture used", () => {
    const pictures = files.filter((path) =>
      /^docs\/images\/.+\.(gif|jpe?g|png|svg|webp)$/i.test(path),
    );
    expect(findPageShapeProblems(docs)).toEqual([]);
    expect(findUnusedPictures(allPages, pictures)).toEqual([]);

    const front = (description: string) =>
      `---\r\ndescription: ${description}\r\n---\r\n\r\n# T\r\n`;
    const bad = [
      sample(`${front("Home.")}[a](a.md) [c](c.md)\r\n`, "docs/README.md"),
      sample(`${front("a".repeat(161))}![](images/x.png)\r\n`),
      sample("---\r\ndescription: D.\r\ntitle: T\r\n---\r\n", "docs/b.md"),
    ];
    expect(findPageShapeProblems(bad)).toEqual([
      "docs/a.md has a description of 161 characters. Cut it to 160 or fewer.",
      "docs/a.md:6 has a picture with no alt text. Say what it shows.",
      "docs/b.md must start with front matter that holds only a description.",
      "docs/b.md has 0 `#` titles. Give it one.",
      "docs/b.md is not linked from docs/README.md. Add a link there.",
    ]);
    expect(
      findUnusedPictures(bad, ["docs/images/x.png", "docs/images/y.png"]),
    ).toEqual(["No page shows docs/images/y.png. Use it or delete it."]);
  });

  it("has no em dash or forbidden word", () => {
    expect(findForbiddenWords(docs)).toEqual([]);
    expect(
      findForbiddenWords([
        sample(
          "A `color`, a **Click**, a right-click, https://a.com/color.\r\nPick a color \u2014 now.",
        ),
      ]),
    ).toEqual([
      "docs/a.md:2 has an em dash. See the writing rules and reword it.",
      "docs/a.md:2 has the US spelling of colour. See the writing rules and reword it.",
    ]);
  });
});
