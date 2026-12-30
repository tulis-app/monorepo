// Packs the extension into a .vsix with the Marketplace's own tool and checks
// what is in it. Usage: pnpm check:vsix [--out <folder>]
import {
  constants,
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { listFiles, outFolder } from "../packages/folders.ts";
import { run } from "../packages/programs.ts";
import { bundleExtension, REPO_ROOT } from "./bundle.ts";
import { findVsixProblems, PACKED_FROM } from "./check-vsix.ts";
import { MAX_VSIX_BYTES, readVsix } from "./vsix.ts";

const EXTENSION = join(REPO_ROOT, "packages", "vscode");
const VSCE = join(REPO_ROOT, "node_modules", "@vscode", "vsce", "vsce");

/** Without the settings and tokens that the packing tools read. */
function packingEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(env).filter(([name]) => !/^(?:VSCE|OVSX)_/i.test(name)),
  );
}

async function pack(file: string): Promise<void> {
  let warnings = "";
  const printed = await run(
    { file: process.execPath, first: [VSCE] },
    // Everything the extension needs is in its bundle.
    ["package", "--no-dependencies", "--out", file],
    EXTENSION,
    packingEnv(process.env),
    (stderr) => {
      warnings = stderr;
    },
  );
  for (const line of `${printed}\n${warnings}`.split(/\r?\n/)) {
    if (/WARNING|::warning/.test(line)) console.log(line.trim());
  }
}

/** What each packed file must hold: the same as the file it was made from. */
function readSources(): Map<string, Buffer> {
  const bundle = listFiles(join(EXTENSION, "dist", "bundle")).map(
    (path): [string, string] => [
      `extension/dist/bundle/${path}`,
      `packages/vscode/dist/bundle/${path}`,
    ],
  );
  return new Map(
    [...Object.entries(PACKED_FROM), ...bundle].map(([packed, from]) => [
      packed,
      readFileSync(join(REPO_ROOT, from)),
    ]),
  );
}

async function checkVsix(temp: string, out: string | undefined) {
  await bundleExtension();
  const file = join(temp, "tulis.vsix");
  await pack(file);
  const stats = lstatSync(file);
  if (!stats.isFile() || stats.size > MAX_VSIX_BYTES) {
    throw new Error("The .vsix is not a file of a sane size.");
  }
  const entries = readVsix(readFileSync(file));
  const problems = findVsixProblems({
    entries,
    sources: readSources(),
    localFolders: [REPO_ROOT, homedir()].flatMap((folder) => {
      const plain = folder.replace(/[/\\]+$/, "");
      return [plain, realpathSync.native(plain)];
    }),
  });
  if (problems.length > 0) throw new Error(problems.join("\n"));

  if (out !== undefined) {
    mkdirSync(out, { recursive: true });
    copyFileSync(file, join(out, "tulis.vsix"), constants.COPYFILE_EXCL);
  }
  const size = (stats.size / 1024).toFixed(1);
  console.log(
    `The .vsix is ready: ${String(entries.length)} files, ${size} KB.`,
  );
}

try {
  const out = outFolder(
    process.argv.slice(2),
    "pnpm check:vsix [--out <folder>]",
  );
  const temp = mkdtempSync(join(tmpdir(), "tulis-vsix-"));
  try {
    await checkVsix(temp, out);
  } finally {
    // Windows can hold a file for a moment after a program ends.
    rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
