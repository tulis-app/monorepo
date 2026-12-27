import {
  chmodSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { repoRefusedMessage } from "./messages.js";
import { runCli } from "./run-cli.js";
import { capture } from "./test-support.js";

const FIRST = "Git blocks this folder, because another user owns it.";
const NO_COMMAND = `${FIRST} Run git status to see how to allow it.`;
const folders: string[] = [];

afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

/** Runs a command where git refuses the folder; `name` is part of its name. */
async function refused(args: readonly string[], name = "") {
  const folder = realpathSync.native(
    mkdtempSync(join(tmpdir(), `tulis-refused-${name}`)),
  );
  folders.push(folder);
  const written = name === "" ? folder : `'${folder}'`;
  const git = join(folder, "git");
  writeFileSync(
    join(folder, "stderr"),
    `fatal: detected dubious ownership in repository at '/docs'\nTo add an exception for this directory, call:\n\n\tgit config --global --add safe.directory ${written}\n`,
  );
  writeFileSync(
    git,
    [
      "#!/bin/sh",
      'if [ "$1" = "--version" ]; then echo "git version 2.40.0"; exit 0; fi',
      'cat "$(dirname "$0")/stderr" >&2',
      "exit 128",
      "",
    ].join("\n"),
  );
  chmodSync(git, 0o755);
  const env = { ...process.env, TULIS_GIT: git, GITHUB_ACTIONS: "" };
  const run = capture(folder, { env });
  const code = await runCli([...args], run.io);
  return { folder, code, stdout: run.stdout(), stderr: run.stderr() };
}

describe("repoRefusedMessage", () => {
  it.each([
    ["/docs", "/docs"],
    ["/home/dev/my docs", '"/home/dev/my docs"'],
  ])("prints the command for %s", (folder, typed) => {
    expect(repoRefusedMessage(folder)).toBe(
      `${FIRST} If you trust it, run:\ngit config --global --add safe.directory ${typed}`,
    );
  });

  it.each([
    undefined,
    "/tmp/$(x)",
    "%(prefix)///wsl.localhost/Ubuntu/home/dev/docs",
    "<folder>",
  ])("prints no command for %s", (folder) => {
    expect(repoRefusedMessage(folder)).toBe(NO_COMMAND);
  });
});

// The stand-in git is a shell script, which Windows can't run.
describe.skipIf(process.platform === "win32")(
  "a folder git blocks, end to end",
  () => {
    it("says how to allow it, with exit code 2", async () => {
      const result = await refused(["index"]);
      expect(result).toEqual({
        folder: result.folder,
        code: 2,
        stdout: "",
        stderr: `${FIRST} If you trust it, run:\ngit config --global --add safe.directory ${result.folder}\n`,
      });
    });

    it("gives the code repo-refused as JSON", async () => {
      const result = await refused(["index", "--format", "json"]);
      expect(result.code).toBe(2);
      expect(JSON.parse(result.stdout)).toMatchObject({
        error: {
          code: "repo-refused",
          message: `${FIRST} If you trust it, run:\ngit config --global --add safe.directory ${result.folder}`,
        },
      });
    });

    it("never puts a folder that a shell would run in a command", async () => {
      const result = await refused(["index"], "$(x)");
      expect(result.code).toBe(2);
      expect(result.stderr).toBe(`${NO_COMMAND}\n`);
      expect(result.stdout).toBe("");
    });
  },
);
