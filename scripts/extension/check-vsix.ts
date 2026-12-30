// What a .vsix of the extension may hold, and what it must not.
import { isTestCode, shown } from "../packages/check-files.ts";
import { EXACT_VERSION, field } from "../packages/check-manifest.ts";
import type { VsixEntry } from "./vsix.ts";

export interface PackedExtension {
  readonly entries: readonly VsixEntry[];
  /** What each packed file must hold, by its path in the .vsix. */
  readonly sources: ReadonlyMap<string, Buffer>;
  /** Folders of this computer that no packed text may name. */
  readonly localFolders: readonly string[];
}

const MANIFEST = "extension/package.json";
const LICENCE = "extension/LICENSE.txt";
const ICON = "media/icon.png";

const LISTING = "extension.vsixmanifest";
/** The two files the packing tool writes itself. */
const WRITTEN = ["[Content_Types].xml", LISTING];

/**
 * What is packed besides the bundle, under the names the tool gives them, and
 * where each comes from.
 */
export const PACKED_FROM: Readonly<Record<string, string>> = {
  [MANIFEST]: "packages/vscode/package.json",
  "extension/readme.md": "packages/vscode/README.md",
  [LICENCE]: "LICENSE",
  [`extension/${ICON}`]: "packages/vscode/media/icon.png",
  "extension/media/tulis.svg": "packages/vscode/media/tulis.svg",
  "extension/dist/third-party-licenses.txt":
    "packages/vscode/dist/third-party-licenses.txt",
  "extension/dist/seeds/variants.yaml":
    "packages/vscode/dist/seeds/variants.yaml",
};

/** A folder as a file might write it: either separator, or escaped. */
function spellings(folder: string): string[] {
  const forward = folder.replaceAll("\\", "/");
  const escaped = folder.replaceAll("\\", "\\\\");
  return [folder, forward, escaped].map((text) => text.toLowerCase());
}

function findTextProblems(
  { path, content }: VsixEntry,
  localFolders: readonly string[],
): string[] {
  if (path.endsWith(".png")) return [];
  const text = content.toString("utf8").toLowerCase();
  const problems: string[] = [];
  const wanted = localFolders
    // A folder such as "/" would be found in any text.
    .filter((folder) => folder.length > 3)
    .flatMap(spellings);
  if (wanted.some((folder) => text.includes(folder))) {
    problems.push(`${path} names a folder of this computer`);
  }
  if (/^\/[/*]# sourcemappingurl=/m.test(text)) {
    problems.push(`${path} holds a source map`);
  }
  if (/^\/\/ .*(?:\.test\.ts|test-support\/)/m.test(text)) {
    problems.push(`${path} holds test code`);
  }
  return problems;
}

function findManifestProblems(manifest: unknown): string[] {
  const problems: string[] = [];
  if (field(manifest, "publisher") !== "tulis-app") {
    problems.push("the publisher is not tulis-app");
  }
  if (field(manifest, "name") !== "tulis") {
    problems.push("the name is not tulis");
  }
  const version = field(manifest, "version");
  if (typeof version !== "string" || !EXACT_VERSION.test(version)) {
    problems.push("the version is not a full version number");
  } else if (version === "0.0.0") {
    problems.push("the version is still 0.0.0");
  }
  for (const key of ["scripts", "dependencies"]) {
    if (field(manifest, key) !== undefined) {
      problems.push(`package.json has ${key}`);
    }
  }
  if (field(manifest, "icon") !== ICON) {
    problems.push(`package.json does not name ${ICON} as the icon`);
  }
  return problems;
}

/** The shops read who made it, and which version it is, from this file. */
function findListingProblems(
  { path, content }: VsixEntry,
  manifest: unknown,
): string[] {
  const version = String(field(manifest, "version"));
  const wanted = ` Id="tulis" Version="${version}" Publisher="tulis-app" `;
  return content.toString("utf8").includes(wanted)
    ? []
    : [`${path} names another extension or version`];
}

/** The packed package.json, or undefined when there is none to read. */
export function packedManifest(entries: readonly VsixEntry[]): unknown {
  const entry = entries.find(({ path }) => path === MANIFEST);
  if (entry === undefined) return undefined;
  try {
    return JSON.parse(entry.content.toString("utf8"));
  } catch {
    return undefined;
  }
}

/** Why the files of a .vsix are not the ones users need. */
export function findVsixProblems(packed: PackedExtension): string[] {
  const { entries, sources, localFolders } = packed;
  const manifest = packedManifest(entries);
  const wanted = new Set([...WRITTEN, ...sources.keys()]);
  const problems: string[] = [];
  const found = new Set<string>();

  for (const entry of entries) {
    const { path, content } = entry;
    const name = shown(path);
    found.add(path);
    if (!wanted.has(path)) problems.push(`${name} does not belong in it`);
    if (path.endsWith(".map")) problems.push(`${name} is a source map`);
    if (isTestCode(path)) problems.push(`${name} is a test file`);
    const source = sources.get(path);
    if (source !== undefined && !content.equals(source)) {
      problems.push(`${name} differs from the file it was made from`);
    }
    if (path === LISTING) {
      problems.push(...findListingProblems(entry, manifest));
    }
    problems.push(...findTextProblems(entry, localFolders));
  }
  for (const path of wanted) {
    if (!found.has(path)) problems.push(`${path} is missing`);
  }
  return [...problems, ...findManifestProblems(manifest)];
}
