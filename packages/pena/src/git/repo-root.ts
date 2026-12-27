import { lstat, stat } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { isInside, resolveRealRoot } from "../paths/safe-path.js";
import { GitCommandError, type GitRunner } from "./git-runner.js";

/** git's exit code for "not a git repository", and for a repo it refuses. */
const NOT_A_REPO_EXIT_CODE = 128;

/**
 * The command git tells the user to run for a repo that another user owns, at
 * the start of a line. The words around it are translated; the command is not.
 * Git puts a tab before it, which is "?" in the safe text of its answer.
 */
const ALLOW_COMMAND =
  /^\s*\??git config --global --add safe\.directory (?<start>.*)$/;

/** A folder as git writes it in a command: plain, or in quotes with ' and ! escaped. */
const PLAIN_FOLDER = /^[A-Za-z0-9+,./:=@_^-]+$/;
const QUOTED_FOLDER = /^'(?:[^'!]|'\\['!]')*'$/;

export type RepoRootResult =
  | { readonly kind: "found"; readonly root: string }
  | {
      readonly kind: "not-a-repo";
      /** git's first error line, already safe; undefined when it said nothing. */
      readonly gitMessage: string | undefined;
    }
  | {
      /** Git will not use the repo, because another user owns its folder. */
      readonly kind: "refused";
      /** The folder as git wrote it in its own command, without its quotes; undefined when it can't be read back exactly, or does not hold the folder that was asked about. */
      readonly folder: string | undefined;
    };

function firstLine(text: string): string | undefined {
  const line = text.split(/\r?\n/, 1)[0] ?? "";
  return line === "" ? undefined : line;
}

/**
 * The folder in git's command, without its quotes. Undefined when it holds an
 * escaped character, a line break, or "?", which the safe text of git's answer
 * has for a character it can't hold.
 */
function unquoteFolder(written: string): string | undefined {
  const folder = written.startsWith("'") ? written.slice(1, -1) : written;
  return folder === "" || /['?\n]/.test(folder) ? undefined : folder;
}

/**
 * The refusal in git's safe answer, or undefined when it holds none. The
 * command is the last thing git says then, so nothing may follow its folder:
 * other answers can repeat text from the repo, which may hold the command too.
 */
export function findRefusal(
  stderr: string,
): { readonly folder: string | undefined } | undefined {
  const lines = stderr.replace(/\n+$/, "").split("\n");
  for (const [number, line] of lines.entries()) {
    const start = ALLOW_COMMAND.exec(line)?.groups?.["start"];
    if (start === undefined) {
      continue;
    }
    // A long answer is cut and ends in "...", with no line break after it.
    if (stderr.endsWith("...")) {
      return { folder: undefined };
    }
    const written = [start, ...lines.slice(number + 1)].join("\n");
    if (PLAIN_FOLDER.test(written) || QUOTED_FOLDER.test(written)) {
      return { folder: unquoteFolder(written) };
    }
  }
  return undefined;
}

/** Drops the one line break git ends its answer with; a path may end in spaces. */
function stripLineBreak(text: string): string {
  if (text.endsWith("\r\n")) {
    return text.slice(0, -2);
  }
  return text.endsWith("\n") ? text.slice(0, -1) : text;
}

/** True when `<root>/.git` is a folder or a file, directly or through a link. */
async function hasGitEntry(root: string): Promise<boolean> {
  const path = join(root, ".git");
  try {
    let entry = await lstat(path);
    if (entry.isSymbolicLink()) {
      entry = await stat(path);
    }
    return entry.isDirectory() || entry.isFile();
  } catch {
    return false;
  }
}

/** True when `folder` is `root` or below it, comparing real paths, so links and other spellings of a folder still match. */
async function isAtOrInside(root: string, folder: string): Promise<boolean> {
  const realRoot = await resolveRealRoot(root);
  const realFolder = await resolveRealRoot(folder);
  return realFolder === realRoot || isInside(realRoot, realFolder);
}

/**
 * Whether git's command is about the folder that was asked about. A crafted
 * folder name can put a command for any other folder in git's answer.
 */
async function holdsFolder(root: string, folder: string): Promise<boolean> {
  try {
    return isAbsolute(root) && (await isAtOrInside(root, folder));
  } catch {
    return false;
  }
}

/**
 * The working tree root of the repo that holds `runner.repoDir`. A root
 * without a `.git` entry is refused: a folder inside a clone can be laid out
 * as a repo of its own, with its own settings, and git before 2.38 uses it.
 * Those settings can also name another repo as the root, so a root that does
 * not hold `runner.repoDir` is refused too. Rejects with GitCommandError for
 * any other git failure, and with SafePathError when a folder can't be opened.
 */
export async function findRepoRoot(runner: GitRunner): Promise<RepoRootResult> {
  let output: string;
  try {
    output = await runner.run("rev-parse", ["--show-toplevel"]);
  } catch (error) {
    if (
      error instanceof GitCommandError &&
      error.exitCode === NOT_A_REPO_EXIT_CODE
    ) {
      const refusal = findRefusal(error.stderr);
      if (refusal === undefined) {
        return { kind: "not-a-repo", gitMessage: firstLine(error.stderr) };
      }
      const { folder } = refusal;
      const holds =
        folder !== undefined && (await holdsFolder(folder, runner.repoDir));
      return { kind: "refused", folder: holds ? folder : undefined };
    }
    throw error;
  }
  const root = resolve(stripLineBreak(output));
  if (
    !(await hasGitEntry(root)) ||
    !(await isAtOrInside(root, runner.repoDir))
  ) {
    return { kind: "not-a-repo", gitMessage: undefined };
  }
  return { kind: "found", root };
}
