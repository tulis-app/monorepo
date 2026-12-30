// The folders the package checks read from and write to.
import { lstatSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";

/** The folder named by `--out`, which must be new or empty. */
export function outFolder(
  args: readonly string[],
  usage: string,
): string | undefined {
  const rest = args[0] === "--" ? args.slice(1) : args;
  if (rest.length === 0) return undefined;
  const [flag, folder, ...more] = rest;
  if (flag !== "--out" || folder === undefined || more.length > 0) {
    throw new Error(`Usage: ${usage}`);
  }
  const out = resolve(folder);
  const stats = lstatSync(out, { throwIfNoEntry: false });
  if (
    stats !== undefined &&
    (!stats.isDirectory() || readdirSync(out).length > 0)
  ) {
    throw new Error(`${out} must not exist, or be an empty folder.`);
  }
  return out;
}

/** The files under a folder, with "/" separators. */
export function listFiles(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      relative(folder, join(entry.parentPath, entry.name)).replaceAll(
        "\\",
        "/",
      ),
    );
}
