import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
  GitSetupError,
  NoProdRefError,
  TeamFileUseError,
  createGitRunner,
  findGit,
} from "@tulis-app/pena";
import { createTestRepo, type TestRepo } from "@tulis-app/testkit";
import { afterEach, describe, expect, it } from "vitest";
import {
  failureFor,
  failureIn,
  openFolder,
  RepoRefusedError,
} from "./open-folder.js";

const repos: TestRepo[] = [];

afterEach(() => {
  for (const repo of repos.splice(0)) repo.cleanup();
});

async function repoWithDocs(): Promise<TestRepo> {
  const repo = await createTestRepo();
  repos.push(repo);
  await repo.commit({ message: "docs", files: { "docs/a.md": "# A\n" } });
  return repo;
}

const setup = { gitPath: undefined };

describe("openFolder", () => {
  it("opens the repo that holds a subfolder", async () => {
    const repo = await repoWithDocs();
    const opened = await openFolder(setup, join(repo.dir, "docs"));
    expect(opened?.repo.root).toBe(resolve(repo.dir));
    expect(opened?.repo.runner.repoDir).toBe(resolve(repo.dir));
    expect(opened?.seeds.length).toBeGreaterThan(0);
  });

  it("gives the team's own word groups file", async () => {
    const repo = await repoWithDocs();
    repo.writeFile(
      ".tulis/variants.yaml",
      "version: 1\nrejected:\n  - variants: [tap, press]\n",
    );
    const opened = await openFolder(setup, repo.dir);
    expect(opened?.team.rejected).toStrictEqual([
      { variants: ["tap", "press"] },
    ]);
  });

  it("is undefined for a folder in no repo", async () => {
    const repo = await repoWithDocs();
    const plain = join(dirname(repo.dir), "plain");
    mkdirSync(plain);
    expect(await openFolder(setup, plain)).toBeUndefined();
  });

  it("rejects a broken team file", async () => {
    const repo = await repoWithDocs();
    repo.writeFile(".tulis/config.yaml", "version: [\n");
    await expect(openFolder(setup, repo.dir)).rejects.toThrow(TeamFileUseError);
  });
});

describe("failureIn", () => {
  it("says the folder is gone, whatever git said", async () => {
    const repo = await repoWithDocs();
    const runner = createGitRunner(await findGit(), repo.dir);
    const gone = join(repo.dir, "docs");
    rmSync(gone, { recursive: true });
    const error: unknown = await createGitRunner(runner.git, gone)
      .run("rev-parse", ["--git-common-dir"])
      .catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(Error);
    expect(await failureIn(setup, gone, error)).toMatchObject({
      problem: "folder-gone",
    });
  });

  it("says the main branch is missing when branches can't be listed", async () => {
    const repo = await repoWithDocs();
    const outcome = await failureIn(
      { gitPath: join(repo.dir, "no-such-git") },
      repo.dir,
      new NoProdRefError("main", []),
    );
    expect(outcome).toMatchObject({
      problem: "no-prod-branch",
      branch: "main",
    });
  });
});

describe("the path of a team file that can't be used", () => {
  const BROKEN = "version: [\n";
  const config = join(".tulis", "config.yaml");

  async function failureOf(folder: string): Promise<object> {
    const error: unknown = await openFolder(setup, folder).catch(
      (thrown: unknown) => thrown,
    );
    expect(error).toBeInstanceOf(TeamFileUseError);
    return failureFor(error);
  }

  // Windows needs a special right to make a link to a file.
  it.skipIf(process.platform === "win32")(
    "is not sent for a link to a file outside the repo",
    async () => {
      const repo = await repoWithDocs();
      const secret = join(dirname(repo.dir), "secret.yaml");
      writeFileSync(secret, BROKEN);
      mkdirSync(join(repo.dir, ".tulis"));
      symlinkSync(secret, join(repo.dir, config));
      expect(readFileSync(join(repo.dir, config), "utf8")).toBe(BROKEN);
      const failure = await failureOf(repo.dir);
      expect(failure).toMatchObject({ problem: "team-file" });
      expect(failure).not.toHaveProperty("path");
    },
  );

  it("is not sent through a link to a folder outside the repo", async () => {
    const repo = await repoWithDocs();
    const outside = join(dirname(repo.dir), "outside");
    mkdirSync(outside);
    writeFileSync(join(outside, "config.yaml"), BROKEN);
    symlinkSync(outside, join(repo.dir, ".tulis"), "junction");
    expect(readFileSync(join(repo.dir, config), "utf8")).toBe(BROKEN);
    const failure = await failureOf(repo.dir);
    expect(failure).toMatchObject({ problem: "team-file" });
    expect(failure).not.toHaveProperty("path");
  });

  it.skipIf(process.platform === "win32")(
    "is sent for a link that stays inside the repo",
    async () => {
      const repo = await repoWithDocs();
      repo.writeFile("shared.yaml", BROKEN);
      mkdirSync(join(repo.dir, ".tulis"));
      symlinkSync(join(repo.dir, "shared.yaml"), join(repo.dir, config));
      expect(await failureOf(repo.dir)).toMatchObject({
        path: join(resolve(repo.dir), config),
      });
    },
  );

  it("is not sent for a folder where the file should be", async () => {
    const repo = await repoWithDocs();
    mkdirSync(join(repo.dir, config), { recursive: true });
    const failure = await failureOf(repo.dir);
    expect(failure).toMatchObject({ problem: "team-file" });
    expect(failure).not.toHaveProperty("path");
  });
});

describe("failureFor", () => {
  it.each([
    [new GitSetupError("not-found", "words"), "no-git"],
    [new NoProdRefError("a b", []), "no-prod-branch"],
    [new TeamFileUseError(".tulis/other.yaml", []), "team-file"],
  ])("names %s without its message", (error, problem) => {
    expect(failureFor(error)).toStrictEqual({
      kind: "failed",
      problem,
      errorName: undefined,
    });
  });

  it("adds the branch, and the file and line of a team file", () => {
    expect(failureFor(new NoProdRefError("main", []))).toMatchObject({
      branch: "main",
    });
    const issue = { key: "", line: 3, message: "words" };
    expect(
      failureFor(new TeamFileUseError(".tulis/config.yaml", [issue])),
    ).toStrictEqual({
      kind: "failed",
      problem: "team-file",
      errorName: undefined,
      file: ".tulis/config.yaml",
      line: 3,
    });
  });

  it("names a refused repo, with no path", () => {
    expect(failureFor(new RepoRefusedError())).toStrictEqual({
      kind: "failed",
      problem: "repo-refused",
      errorName: undefined,
    });
  });

  // The stand-in git is a shell script, which Windows can't run.
  it.skipIf(process.platform === "win32")(
    "says so when git refuses the folder",
    async () => {
      const folder = mkdtempSync(join(tmpdir(), "tulis-refused-"));
      try {
        const gitPath = join(folder, "git");
        writeFileSync(
          gitPath,
          [
            "#!/bin/sh",
            'if [ "$1" = "--version" ]; then echo "git version 2.40.0"; exit 0; fi',
            "printf '\\tgit config --global --add safe.directory /x\\n' >&2",
            "exit 128",
            "",
          ].join("\n"),
          { mode: 0o755 },
        );
        const error: unknown = await openFolder({ gitPath }, folder).catch(
          (thrown: unknown) => thrown,
        );
        expect(await failureIn({ gitPath }, folder, error)).toStrictEqual({
          kind: "failed",
          problem: "repo-refused",
          errorName: undefined,
        });
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    },
  );

  it("gives only the class name of any other error", () => {
    expect(failureFor(new RangeError("words"))).toStrictEqual({
      kind: "failed",
      problem: "other",
      errorName: "RangeError",
    });
  });
});
