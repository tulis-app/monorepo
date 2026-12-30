// Packs the two npm packages, checks what is in them, and installs and runs
// them. Usage: pnpm check:packages [--out <folder>]
import {
  constants,
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findFileProblems } from "./check-files.ts";
import { field, findManifestProblems } from "./check-manifest.ts";
import { pnpmProgram, run } from "./programs.ts";
import { readTarball, type TarEntry } from "./tarball.ts";
import { tryInstall } from "./try-install.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const MAX_TARBALL_BYTES = 10 * 1024 * 1024;
const MAX_SHOWN_PROBLEMS = 40;
const PACKAGES = [
  { name: "pena", extras: ["seeds/variants.yaml"] },
  { name: "cli", extras: [] },
];

interface Packed {
  readonly tarball: string;
  readonly manifest: unknown;
  readonly problems: readonly string[];
}

function outFolder(args: readonly string[]): string | undefined {
  const rest = args[0] === "--" ? args.slice(1) : args;
  if (rest.length === 0) return undefined;
  const [flag, folder, ...more] = rest;
  if (flag !== "--out" || folder === undefined || more.length > 0) {
    throw new Error("Usage: pnpm check:packages [--out <folder>]");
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

function listFiles(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      relative(folder, join(entry.parentPath, entry.name)).replaceAll(
        "\\",
        "/",
      ),
    );
}

function manifestIn(entries: readonly TarEntry[]): unknown {
  const entry = entries.find(({ path }) => path === "package/package.json");
  return entry === undefined
    ? undefined
    : JSON.parse(entry.content.toString("utf8"));
}

async function pack(
  name: string,
  extras: readonly string[],
  temp: string,
): Promise<Packed> {
  const folder = join(ROOT, "packages", name);
  const into = join(temp, name);
  mkdirSync(into);
  const pnpm = pnpmProgram(process.env.npm_execpath, process.execPath);
  await run(pnpm, ["pack", "--pack-destination", into], folder);
  const [file, ...more] = readdirSync(into);
  if (
    file === undefined ||
    more.length > 0 ||
    !/^[a-z0-9][a-z0-9.-]*\.tgz$/.test(file)
  ) {
    throw new Error(`pnpm pack did not make one tarball for ${name}`);
  }
  const tarball = join(into, file);
  const stats = lstatSync(tarball);
  if (!stats.isFile() || stats.size > MAX_TARBALL_BYTES) {
    throw new Error(`The ${name} tarball is not a file of a sane size.`);
  }
  const entries = readTarball(readFileSync(tarball));
  const count = entries.filter(({ kind }) => kind === "file").length;
  const size = (stats.size / 1024).toFixed(1);
  console.log(`${name}: ${String(count)} files, ${size} KB packed`);
  const problems = findFileProblems({
    entries,
    extras,
    sources: listFiles(join(folder, "src")),
    license: readFileSync(join(ROOT, "LICENSE")),
  });
  return {
    tarball,
    manifest: manifestIn(entries),
    problems: problems.map((problem) => `${name}: ${problem}`),
  };
}

function reasons(problems: readonly string[]): string {
  const lines = problems.slice(0, MAX_SHOWN_PROBLEMS);
  const more = problems.length - lines.length;
  if (more > 0) lines.push(`and ${String(more)} more`);
  if (problems.some((line) => /is missing$|no matching source/.test(line))) {
    lines.push(
      "If the build output is old, delete the dist folder and " +
        "tsconfig.tsbuildinfo in packages/pena and packages/cli, then run " +
        "pnpm typecheck.",
    );
  }
  return lines.join("\n");
}

async function checkPackages(temp: string, out: string | undefined) {
  const made: Packed[] = [];
  for (const { name, extras } of PACKAGES) {
    made.push(await pack(name, extras, temp));
  }
  const [pena, cli] = made;
  if (pena === undefined || cli === undefined) return;
  const problems = [
    ...pena.problems,
    ...cli.problems,
    ...findManifestProblems(pena.manifest, cli.manifest),
  ];
  if (problems.length > 0) throw new Error(reasons(problems));

  const version = String(field(cli.manifest, "version"));
  await tryInstall(temp, [pena.tarball, cli.tarball], version);
  if (out !== undefined) {
    mkdirSync(out, { recursive: true });
    const { COPYFILE_EXCL } = constants;
    copyFileSync(pena.tarball, join(out, "pena.tgz"), COPYFILE_EXCL);
    copyFileSync(cli.tarball, join(out, "cli.tgz"), COPYFILE_EXCL);
  }
  console.log("Packages are ready.");
}

try {
  const out = outFolder(process.argv.slice(2));
  const temp = mkdtempSync(join(tmpdir(), "tulis-packages-"));
  try {
    await checkPackages(temp, out);
  } finally {
    // Windows can hold a file for a moment after a program ends.
    rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
