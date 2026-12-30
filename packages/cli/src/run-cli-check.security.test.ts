import { symlinkSync, truncateSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTestRepo, type TestRepo } from "@tulis-app/testkit";
import { runCli } from "./run-cli.js";
import { capture, checkPageText, repoForCheck } from "./test-support.js";

const ESC = String.fromCodePoint(0x1b);
// File links need admin rights on Windows, and file names with ESC are not
// allowed there.
const isWindows = process.platform === "win32";

const repos: TestRepo[] = [];
afterEach(() => {
  for (const repo of repos.splice(0)) {
    repo.cleanup();
  }
});

async function checkRepo(
  extra: Readonly<Record<string, string>> = {},
): Promise<TestRepo> {
  const repo = await repoForCheck(extra);
  repos.push(repo);
  return repo;
}

describe("tulis check: paths", () => {
  it("refuses a page outside the repo, by relative and absolute path", async () => {
    const repo = await checkRepo();
    const outside = await createTestRepo();
    repos.push(outside);
    outside.writeFile("outside.md", "# Outside\n");

    const relative = capture(join(repo.dir, "docs"));
    expect(await runCli(["check", "../../outside.md"], relative.io)).toBe(2);
    expect(relative.stderr()).toContain("outside");
    expect(relative.stdout()).toBe("");

    const absolute = capture(repo.dir);
    expect(
      await runCli(["check", join(outside.dir, "outside.md")], absolute.io),
    ).toBe(2);
    expect(absolute.stderr()).toContain("outside");
    expect(absolute.stdout()).toBe("");
  });

  it.skipIf(isWindows)(
    "never follows or reads a link, in or out of the repo",
    { timeout: 30_000 },
    async () => {
      const repo = await checkRepo();
      const outside = await createTestRepo();
      repos.push(outside);
      const marker = "MARKER-FROM-OUTSIDE";
      outside.writeFile("secret.md", `# ${marker}\n\nlogin ${marker}\n`);
      // Over the size limit: reading even its size would change the reason.
      truncateSync(join(outside.dir, "secret.md"), 50_000_000);
      symlinkSync(
        join(outside.dir, "secret.md"),
        join(repo.dir, "docs", "out-link.md"),
      );
      const guide = "docs/guides/guide-2.md";
      symlinkSync(join(repo.dir, guide), join(repo.dir, "docs", "in-link.md"));
      symlinkSync(outside.dir, join(repo.dir, "docs", "folder-link"));
      const links = [
        "docs/in-link.md",
        "docs/out-link.md",
        "docs/folder-link/secret.md",
      ];
      const [first = "", ...others] = links;
      // Typed order, with the first link typed twice.
      const args = ["check", first, guide, ...others, `./${first}`];

      for (const format of ["text", "json", "github"]) {
        const run = capture(repo.dir);
        expect(await runCli([...args, "--format", format], run.io)).toBe(0);
        expect(run.stdout() + run.stderr()).not.toContain(marker);
        expect(run.stdout()).toContain("linked folder");
        if (format === "json") {
          const { pages } = JSON.parse(run.stdout()) as {
            pages: { file: string; notChecked?: { reason: string } }[];
          };
          expect(
            pages.map((page) => [page.file, page.notChecked?.reason]),
          ).toEqual([
            [first, "link"],
            [guide, undefined],
            ...others.map((file) => [file, "link"]),
          ]);
        }
      }

      // A missing page still stops the whole run.
      const stopped = capture(repo.dir);
      expect(await runCli([...args, "docs/gone.md"], stopped.io)).toBe(2);
      expect(stopped.stdout()).toBe("");
      expect(stopped.stderr()).toContain("docs/gone.md");
    },
  );

  it("checks a page named --scope.md when given after --", async () => {
    const repo = await checkRepo();
    await repo.commit({
      message: "odd name",
      files: { "docs/guides/--scope.md": checkPageText("login") },
    });
    const run = capture(join(repo.dir, "docs", "guides"));
    expect(await runCli(["check", "--", "--scope.md"], run.io)).toBe(0);
    expect(run.stdout()).toContain("docs/guides/--scope.md\n");
    expect(run.stdout()).toContain("  Line 5 ");
  });
});

describe("tulis check: text from the repo", () => {
  it("prints no raw ESC for evidence text that holds one", async () => {
    const files: Record<string, string> = {};
    for (let i = 2; i <= 8; i++) {
      files[`docs/guides/guide-${String(i)}.md`] =
        `# Set up the agent\n\n## Next steps\n\nYou log in${ESC}[31m first.\n`;
    }
    const repo = await checkRepo(files);
    await repo.commit({
      message: "new page",
      files: { "docs/guides/fresh.md": checkPageText("login") },
    });
    for (const format of ["text", "json"]) {
      const run = capture(repo.dir);
      expect(
        await runCli(
          ["check", "docs/guides/fresh.md", "--format", format],
          run.io,
        ),
      ).toBe(0);
      expect(run.stdout()).toContain("first.");
      expect(run.stdout()).not.toContain(ESC);
      expect(run.stderr()).not.toContain(ESC);
    }
  });

  it.skipIf(isWindows)(
    "skips a page name with ESC and prints it without the raw character",
    async () => {
      const repo = await checkRepo();
      const name = `docs/guides/a${ESC}[31mb.md`;
      await repo.commit({
        message: "hostile",
        files: { [name]: checkPageText("login") },
      });
      const run = capture(repo.dir);
      expect(await runCli(["check", name], run.io)).toBe(0);
      expect(run.stdout()).toBe(
        "docs/guides/a?[31mb.md\nNot checked: unsafe characters in its name.\n",
      );
      expect(run.stderr()).not.toContain(ESC);
    },
  );
});
