import { execFile } from "node:child_process";
import {
  buildGitArgs,
  buildGitEnv,
  type GitRunner,
} from "../corpora/fetch-corpus.ts";

const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

/**
 * Git for the throwaway copies: the same hardening as the corpora scripts, no
 * transport at all, and no download of file contents a saved corpus lacks.
 */
export function createBenchGit(): GitRunner {
  return (args, cwd, timeoutMs) =>
    new Promise<string>((resolve, reject) => {
      execFile(
        "git",
        buildGitArgs(args, []),
        {
          cwd,
          timeout: timeoutMs,
          env: { ...buildGitEnv(process.env), GIT_NO_LAZY_FETCH: "1" },
          maxBuffer: MAX_OUTPUT_BYTES,
          windowsHide: true,
        },
        (error, stdout, stderr) => {
          if (error === null) {
            resolve(stdout);
            return;
          }
          reject(
            new Error(`git failed in ${cwd}: ${stderr.trim()}`, {
              cause: error,
            }),
          );
        },
      );
    });
}
