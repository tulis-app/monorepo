// The licence texts of the npm packages whose code is packed into the
// extension, worked out from what esbuild says it read.
import { lstat, readdir, readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Metafile } from "esbuild";

const MAX_FILE_BYTES = 256 * 1024;

const LICENCE_FILE =
  /^(?:licen[cs]e|copying)(?:[-.](?:mit|bsd|apache|isc))?(?:\.(?:md|markdown|txt))?$/i;
const NAMED_LICENCE_FILE = /^licen[cs]e[-_.]./i;
const NOTICE_FILE = /^notice(?:\.(?:md|markdown|txt))?$/i;
const THIRD_PARTY_FILE = /^third[-_]?party[-_]?(?:notice|licen[cs]e)/i;
// A file of code or a picture can carry one of these names, and is no text.
const NOT_TEXT =
  /\.(?:[cm]?[jt]sx?|jsonc?|json5|map|node|wasm|ya?ml|py|sh|ps1|cmd|bat|exe|dll|html?|css|svg|png|jpe?g|gif)$/i;

const HEADING = "Third-party code packed into Tulis for VS Code.";
const DIVIDER = "-".repeat(72);

export interface SuppliedText {
  readonly file: string;
  /**
   * Which code taken from elsewhere the text is for. It is then added to the
   * package's own texts. Without this, it stands in for a missing licence file.
   */
  readonly covers?: string;
}

function ownFile(name: string): string {
  return fileURLToPath(new URL(`licenses/${name}`, import.meta.url));
}

/**
 * Texts that a package does not ship itself, by its exact name and version.
 * Each package must still be packed at that version, or the build fails and
 * the entry has to be looked at again.
 */
export const SUPPLIED_TEXTS: ReadonlyMap<string, SuppliedText> = new Map([
  ["format@0.2.2", { file: ownFile("format-0.2.2.txt") }],
  [
    "compromise@14.20.0",
    {
      file: ownFile("ahocorasick.txt"),
      covers:
        "The licence below is for the code that compromise's comments credit to github.com/BrunoRB/ahocorasick.",
    },
  ],
]);

export interface LicenceOptions {
  /** The folder the metafiles' paths start from. */
  readonly root: string;
  readonly supplied?: ReadonlyMap<string, SuppliedText>;
}

interface Manifest {
  readonly name: string;
  readonly version: string;
  readonly licence: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The folder of each npm package that a build read a file from. */
function packageDirs(metafiles: readonly Metafile[]): string[] {
  const dirs = new Set<string>();
  for (const { inputs } of metafiles) {
    for (const input of Object.keys(inputs)) {
      // A module that esbuild swaps for an empty one adds no code.
      if (input.startsWith("(disabled):")) continue;
      const parts = input.split("/");
      const at = parts.lastIndexOf("node_modules");
      if (at === -1) continue;
      const length = parts[at + 1]?.startsWith("@") === true ? 3 : 2;
      dirs.add(parts.slice(0, at + length).join("/"));
    }
  }
  return [...dirs].sort();
}

/** Refuses a package folder that leads outside `node_modules`. */
async function checkedDir(root: string, dir: string): Promise<string> {
  const modules = await realpath(join(root, "node_modules"));
  const real = await realpath(resolve(root, dir));
  const inside = relative(modules, real);
  if (inside === "" || inside.split(sep)[0] === ".." || isAbsolute(inside)) {
    throw new Error(`The package folder ${dir} is not inside node_modules.`);
  }
  return real;
}

/** A plain, small text file with LF line endings and no byte order mark. */
async function readText(path: string, what: string): Promise<string> {
  const stats = await lstat(path);
  if (!stats.isFile()) throw new Error(`${what} is not a plain file.`);
  if (stats.size > MAX_FILE_BYTES) throw new Error(`${what} is too large.`);
  const text = await readFile(path, "utf8");
  return text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trimEnd();
}

/** `license`, or the older `licenses` list that some packages still have. */
function declaredLicence(manifest: Record<string, unknown>): string {
  const { license, licenses } = manifest;
  if (typeof license === "string") return license;
  const types = Array.isArray(licenses)
    ? licenses.flatMap((entry: unknown) =>
        isRecord(entry) && typeof entry["type"] === "string"
          ? [entry["type"]]
          : [],
      )
    : [];
  return types.length === 0 ? "not declared" : types.join(", ");
}

async function readManifest(dir: string, shown: string): Promise<Manifest> {
  const what = `${shown}/package.json`;
  const parsed: unknown = JSON.parse(
    await readText(join(dir, "package.json"), what),
  );
  if (
    !isRecord(parsed) ||
    typeof parsed["name"] !== "string" ||
    typeof parsed["version"] !== "string"
  ) {
    throw new Error(`${what} has no name and version.`);
  }
  const { name, version } = parsed;
  return { name, version, licence: declaredLicence(parsed) };
}

/** The package's licence texts, then its notices. */
async function ownTexts(dir: string, id: string) {
  const entries = await readdir(dir, { withFileTypes: true });
  const names = entries.map((entry) => entry.name).sort();
  const read = async (...patterns: RegExp[]) => {
    const texts: string[] = [];
    const wanted = names.filter(
      (name) =>
        !NOT_TEXT.test(name) && patterns.some((pattern) => pattern.test(name)),
    );
    for (const name of wanted) {
      const text = await readText(join(dir, name), `${name} of ${id}`);
      if (text !== "") texts.push(text);
    }
    return texts;
  };
  return {
    licences: await read(LICENCE_FILE, NAMED_LICENCE_FILE),
    notices: await read(NOTICE_FILE, THIRD_PARTY_FILE),
  };
}

/**
 * One block for each packed package and version, in order. The same input gives
 * the same bytes on every system.
 */
export async function thirdPartyLicences(
  metafiles: readonly Metafile[],
  { root, supplied = SUPPLIED_TEXTS }: LicenceOptions,
): Promise<string> {
  const blocks = new Map<string, string>();
  const missing: string[] = [];
  for (const shown of packageDirs(metafiles)) {
    const dir = await checkedDir(root, shown);
    const { name, version, licence } = await readManifest(dir, shown);
    const id = `${name}@${version}`;
    const { licences, notices } = await ownTexts(dir, id);
    const extra = supplied.get(id);
    const added: string[] = [];
    if (extra !== undefined) {
      const { file, covers } = extra;
      const read = () => readText(file, `The licence text for ${id}`);
      if (covers !== undefined) added.push(covers, await read());
      else if (licences.length === 0) licences.push(await read());
    }
    if (licences.length === 0) {
      missing.push(`${id} (declared licence: ${licence})`);
      continue;
    }
    const head = `${name} ${version}\nLicence: ${licence}`;
    blocks.set(id, [head, ...licences, ...notices, ...added].join("\n\n"));
  }
  if (missing.length > 0) {
    throw new Error(
      `These packages are packed into the extension but have no licence text: ${missing.join("; ")}.`,
    );
  }
  const stale = [...supplied.keys()].filter((id) => !blocks.has(id));
  if (stale.length > 0) {
    throw new Error(
      `A licence text is listed for a package that is no longer packed: ${stale.join(", ")}. Look at the version that is packed now, then change or remove the entry.`,
    );
  }
  const sorted = [...blocks.keys()].sort().map((id) => blocks.get(id) ?? "");
  return `${[HEADING, ...sorted].join(`\n\n${DIVIDER}\n\n`)}\n`;
}
