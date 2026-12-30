import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createTestRepo, type TestRepo } from "@tulis-app/testkit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGitRunner, type GitRunner } from "../corpora/fetch-corpus.ts";
import { createBenchGit } from "./bench-git.ts";

const TIME_LIMIT_MS = 20_000;
const SLOW = { timeout: 30_000 };

/** Clones without file contents, the way the corpora are saved. */
async function cloneWithoutContents(
  git: GitRunner,
  source: string,
  target: string,
): Promise<void> {
  await git(
    [
      "clone",
      "-q",
      "--no-checkout",
      "--filter=blob:none",
      "--",
      pathToFileURL(source).href,
      target,
    ],
    source,
    TIME_LIMIT_MS,
  );
}

describe("createBenchGit", () => {
  const temp = mkdtempSync(join(tmpdir(), "bench-git-test-"));
  const fileGit = createGitRunner({ allowedProtocols: ["file"] });
  let repo: TestRepo;

  beforeAll(async () => {
    repo = await createTestRepo();
    await repo.commit({ message: "docs", files: { "a.md": "Hello.\n" } });
    await repo.git(["config", "uploadpack.allowFilter", "true"]);
  });

  afterAll(() => {
    repo.cleanup();
    rmSync(temp, { recursive: true, force: true });
  });

  it("uses no transport", SLOW, async () => {
    const ask = ["ls-remote", "--", pathToFileURL(repo.dir).href];
    // The control: git that may use this transport does reach the repo.
    expect(await fileGit(ask, temp, TIME_LIMIT_MS)).toContain("HEAD");
    await expect(createBenchGit()(ask, temp, TIME_LIMIT_MS)).rejects.toThrow(
      "not allowed",
    );
  });

  it("never asks for contents the saved docs lack", SLOW, async () => {
    const clone = join(temp, "clone");
    await cloneWithoutContents(fileGit, repo.dir, clone);
    // Lets the transport through, so that only the download rule can stop it.
    const show = ["-c", "protocol.file.allow=always", "show", "HEAD:a.md"];
    await expect(createBenchGit()(show, clone, TIME_LIMIT_MS)).rejects.toThrow(
      "git failed",
    );
    // The control, last because it brings the contents in.
    expect(await fileGit(show, clone, TIME_LIMIT_MS)).toBe("Hello.\n");
  });
});
