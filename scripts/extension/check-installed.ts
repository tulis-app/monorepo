// Installs a packed extension into the throwaway folders of a window check,
// with VS Code's own command line, and asks VS Code what it then lists.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { field } from "../packages/check-manifest.ts";
import { run } from "../packages/programs.ts";
import { launchEnv, oneLine, type Row } from "./check-parts.ts";
import { packedManifest } from "./check-vsix.ts";
import { MAX_VSIX_BYTES, readVsix } from "./vsix.ts";

export interface Vsix {
  /** Absolute. */
  readonly file: string;
  readonly version: string;
}

/** The .vsix named after `--vsix`, or undefined without that option. */
export function vsixOption(args: readonly string[]): Vsix | undefined {
  const at = args.indexOf("--vsix");
  if (at === -1) return undefined;
  const named = args[at + 1];
  if (named === undefined) {
    throw new Error("Usage: pnpm check:extension [--vsix <file>]");
  }
  const file = resolve(named);
  const stats = statSync(file);
  if (!stats.isFile() || stats.size > MAX_VSIX_BYTES) {
    throw new Error("The .vsix is not a file of a sane size.");
  }
  const version = field(
    packedManifest(readVsix(readFileSync(file))),
    "version",
  );
  // It becomes part of a folder's name.
  if (typeof version !== "string" || !/^[0-9][0-9A-Za-z.-]*$/.test(version)) {
    throw new Error("The .vsix names no version.");
  }
  return { file, version };
}

/**
 * The development extension VS Code needs before it runs checks. It does
 * nothing, so whatever answers as Tulis is the installed one.
 */
export async function writeEmptyHost(folder: string): Promise<string> {
  await mkdir(folder);
  await writeFile(
    join(folder, "package.json"),
    JSON.stringify({
      name: "check-host",
      publisher: "tulis-check",
      version: "1.0.0",
      engines: { vscode: "*" },
    }),
  );
  return folder;
}

export interface InstallOptions {
  readonly program: string;
  /** VS Code's product.json; its command line sits beside it. */
  readonly product: string;
  readonly vsix: Vsix;
  /** The throwaway folder of the window. */
  readonly temp: string;
}

export interface Installed {
  /** Where the installed extension is. */
  readonly folder: string;
  readonly row: Row;
}

/** The options that keep this start of VS Code inside `temp`. */
function folderArgs(temp: string): string[] {
  return [
    `--user-data-dir=${join(temp, "user-data")}`,
    `--extensions-dir=${join(temp, "extensions")}`,
    `--shared-data-dir=${join(temp, "shared-data")}`,
    `--agent-plugins-dir=${join(temp, "agent-plugins")}`,
  ];
}

export async function installVsix(options: InstallOptions): Promise<Installed> {
  const { program, product, vsix, temp } = options;
  const cli = join(dirname(product), "out", "cli.js");
  if (!existsSync(cli)) {
    throw new Error("VS Code's command line was not found.");
  }
  // The program then runs as Node, the way VS Code's own `code` command does.
  const env = { ...launchEnv(process.env, temp), ELECTRON_RUN_AS_NODE: "1" };
  const code = (args: readonly string[]) =>
    run({ file: program, first: [cli, ...folderArgs(temp)] }, args, temp, env);
  await code(["--install-extension", vsix.file]);
  const listed = await code(["--list-extensions", "--show-versions"]);

  const wanted = `tulis-app.tulis@${vsix.version}`;
  const lines = listed.split(/\r?\n/).map((line) => line.trim());
  const name = `VS Code lists ${wanted}`;
  const ok = lines.includes(wanted);
  const folders = readdirSync(join(temp, "extensions")).filter((entry) =>
    entry.startsWith("tulis-app.tulis-"),
  );
  const [folder, ...others] = folders;
  if (folder === undefined || others.length > 0) {
    throw new Error("VS Code did not install the extension in one folder.");
  }
  return {
    folder: join(temp, "extensions", folder),
    row: { name, ok, detail: ok ? "" : oneLine(lines.join(" ")) },
  };
}
