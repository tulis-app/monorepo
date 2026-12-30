import { shown } from "./check-files.ts";

export const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const DEPENDENCY_KEYS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
];

/** A key of an object from JSON, or undefined. */
export function field(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) return undefined;
  return new Map<string, unknown>(Object.entries(value)).get(key);
}

function findOneManifestProblems(name: string, manifest: unknown): string[] {
  const problems: string[] = [];
  const version = field(manifest, "version");
  if (typeof version !== "string" || !EXACT_VERSION.test(version)) {
    problems.push(`${name}: the version is not a full version number`);
  } else if (version === "0.0.0") {
    problems.push(`${name}: the version is still 0.0.0`);
  }
  if (field(manifest, "private") !== undefined) {
    problems.push(`${name}: package.json says "private"`);
  }
  if (field(manifest, "scripts") !== undefined) {
    problems.push(`${name}: package.json has scripts`);
  }
  if (JSON.stringify(manifest ?? null).includes("workspace:")) {
    problems.push(`${name}: package.json still says "workspace:"`);
  }
  for (const key of DEPENDENCY_KEYS) {
    const list = field(manifest, key);
    if (typeof list !== "object" || list === null) continue;
    for (const [dependency, wanted] of Object.entries(list)) {
      if (typeof wanted !== "string" || !EXACT_VERSION.test(wanted)) {
        problems.push(
          `${name}: ${shown(dependency)} in ${key} is not an exact version`,
        );
      }
    }
  }
  return problems;
}

/** Why the two packed package.json files are not ready for npm. */
export function findManifestProblems(pena: unknown, cli: unknown): string[] {
  const problems = [
    ...findOneManifestProblems("pena", pena),
    ...findOneManifestProblems("cli", cli),
  ];
  const version = field(pena, "version");
  if (field(cli, "version") !== version) {
    problems.push("the two versions are not the same");
  }
  const used = field(field(cli, "dependencies"), "@tulis-app/pena");
  if (used !== version) {
    problems.push("cli does not depend on exactly this version of pena");
  }
  return problems;
}
