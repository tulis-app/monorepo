import { existsSync, readlinkSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTestRepo, type TestRepo } from "./git-repo.js";
import { repoTemplate } from "./repo-template.js";

async function build(): Promise<TestRepo> {
  const repo = await createTestRepo();
  await repo.commit({ message: "one", files: { "docs/a.md": "one\n" } });
  return repo;
}

const head = async (repo: TestRepo): Promise<string> =>
  (await repo.git(["rev-parse", "HEAD"])).trim();

describe("repoTemplate", () => {
  it("builds once, keeps each copy to itself and removes what it built", async () => {
    const sources: TestRepo[] = [];
    const template = repoTemplate(async () => {
      const repo = await build();
      sources.push(repo);
      return repo;
    });
    const [first, second] = await Promise.all([
      template.copy(),
      template.copy(),
    ]);
    const [source] = sources;
    expect(sources).toHaveLength(1);
    const start = await head(second);

    await first.commit({ message: "two", files: { "docs/a.md": "two\n" } });
    await first.git(["config", "tulis.probe", "x"]);

    const later = await template.copy();
    for (const other of [second, later, source]) {
      expect(other?.readFile("docs/a.md").toString()).toBe("one\n");
      expect(other && (await head(other))).toBe(start);
      await expect(other?.git(["config", "tulis.probe"])).rejects.toThrow();
    }

    await template.cleanup();
    expect(existsSync(source?.dir ?? "")).toBe(false);
    // The copies are their own repos.
    expect(await head(second)).toBe(start);
    for (const repo of [first, second, later]) repo.cleanup();
  });

  // Windows needs extra rights to make a link to a file.
  it.skipIf(process.platform === "win32")(
    "keeps a relative link inside the copy",
    async () => {
      const template = repoTemplate(async () => {
        const repo = await build();
        symlinkSync("a.md", join(repo.dir, "docs", "link.md"));
        return repo;
      });
      const copy = await template.copy();
      expect(readlinkSync(join(copy.dir, "docs", "link.md"))).toBe("a.md");
      copy.cleanup();
      await template.cleanup();
    },
  );

  it("gives a failed build's error to every caller, and still cleans up", async () => {
    let builds = 0;
    const template = repoTemplate(() => {
      builds += 1;
      return Promise.reject(new Error("no repo"));
    });
    const calls = [template.copy(), template.copy()];
    for (const call of calls) {
      await expect(call).rejects.toThrow("no repo");
    }
    await expect(template.copy()).rejects.toThrow("no repo");
    expect(builds).toBe(1);
    await expect(template.cleanup()).resolves.toBeUndefined();
  });
});
