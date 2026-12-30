// How to start pnpm and npm without a shell. On Windows their commands are
// .cmd files, which only a shell can start.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

export interface Program {
  readonly file: string;
  /** Arguments that come before the caller's own. */
  readonly first: readonly string[];
}

const TIMEOUT_MS = 5 * 60 * 1000;
const MAX_OUTPUT_BYTES = 16 * 1024 * 1024;

/**
 * The pnpm that runs this script, which it names in npm_execpath: either a
 * program of its own or a JavaScript file for Node.
 */
export function pnpmProgram(
  execPath: string | undefined,
  node: string,
): Program {
  if (execPath === undefined || /\.(?:cmd|bat|ps1)$/i.test(execPath)) {
    throw new Error("Run this with: pnpm check:packages");
  }
  return /\.[cm]?js$/i.test(execPath)
    ? { file: node, first: [execPath] }
    : { file: execPath, first: [] };
}

/** The npm that came with this Node, started as a JavaScript file. */
export function npmProgram(
  node: string,
  exists: (path: string) => boolean = existsSync,
): Program {
  const inNpm = join("node_modules", "npm", "bin", "npm-cli.js");
  const found = [
    // Windows keeps it next to node.exe, other systems under lib/.
    join(dirname(node), inNpm),
    join(dirname(node), "..", "lib", inNpm),
  ].find((path) => exists(path));
  if (found === undefined) {
    throw new Error("Could not find the npm that comes with Node.");
  }
  return { file: node, first: [found] };
}

/**
 * Runs a program with no shell, and resolves with what it printed. `warned`
 * is given what it wrote to standard error on a run that went well.
 */
export function run(
  program: Program,
  args: readonly string[],
  cwd: string,
  env: NodeJS.ProcessEnv = process.env,
  warned?: (stderr: string) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      program.file,
      [...program.first, ...args],
      { cwd, env, timeout: TIMEOUT_MS, maxBuffer: MAX_OUTPUT_BYTES },
      (error, stdout, stderr) => {
        if (error === null && !child.killed) {
          warned?.(stderr);
          resolve(stdout);
          return;
        }
        const what = args.slice(0, 2).join(" ");
        const said = stderr.trim().slice(-2000);
        reject(new Error(`"${what}" failed in ${cwd}\n${said}`));
      },
    );
  });
}
