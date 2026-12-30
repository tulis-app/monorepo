import type { TarEntry } from "./tarball.ts";

export interface PackedPackage {
  readonly entries: readonly TarEntry[];
  /** The files under the package's src/, with "/" separators. */
  readonly sources: readonly string[];
  /** The root LICENSE. */
  readonly license: Buffer;
  /** Files shipped from outside dist/, besides the three every package has. */
  readonly extras: readonly string[];
}

const TEST_FILE = /\.test\.(?:ts|js|d\.ts)$/;
const TEST_SUPPORT = /(?:^|[/-])test-support(?:\/|\.(?:ts|js|d\.ts)$)/;
const BUILT = /^dist\/(.+?)(?:\.d\.ts|\.js)$/;

export function isTestCode(path: string): boolean {
  return TEST_FILE.test(path) || TEST_SUPPORT.test(path);
}

/** Printable ASCII only, so a strange name can't disturb the terminal or CI. */
export function shown(text: string): string {
  return text.slice(0, 200).replace(/[^\x20-\x7e]/g, "?");
}

/** The path inside the package, or null when it could lead out of it. */
function pathInPackage(path: string): string | null {
  const [top, ...parts] = path.split("/");
  const unsafe =
    top !== "package" ||
    parts.length === 0 ||
    parts.some((part) => ["", ".", ".."].includes(part)) ||
    /[^\x20-\x7e]|[\\:]/.test(path);
  return unsafe ? null : parts.join("/");
}

function findPathProblem(
  path: string,
  made: ReadonlySet<string>,
  required: readonly string[],
): string | null {
  if (isTestCode(path)) return "is a test or test helper file";
  if (path.endsWith(".map")) return "is a source map";
  if (required.includes(path)) return null;
  if (!path.startsWith("dist/")) return "does not belong in a package";
  const source = BUILT.exec(path)?.[1];
  return source !== undefined && made.has(source)
    ? null
    : "has no matching source file";
}

/** Why the files of a packed package are not the ones users need. */
export function findFileProblems(packed: PackedPackage): string[] {
  const code = packed.sources.filter(
    (path) =>
      path.endsWith(".ts") && !path.endsWith(".d.ts") && !isTestCode(path),
  );
  const made = new Set(code.map((path) => path.slice(0, -".ts".length)));
  const required = ["package.json", "README.md", "LICENSE", ...packed.extras];
  const problems: string[] = [];
  const found = new Set<string>();

  for (const entry of packed.entries) {
    const path = pathInPackage(entry.path);
    if (path === null) {
      problems.push(`${shown(entry.path)} is an unsafe path`);
      continue;
    }
    if (found.has(path)) problems.push(`${path} is in the tarball twice`);
    found.add(path);
    if (entry.kind !== "file") {
      problems.push(`${path} is not a plain file`);
      continue;
    }
    const problem = findPathProblem(path, made, required);
    if (problem !== null) problems.push(`${path} ${problem}`);
    if (path === "LICENSE" && !entry.content.equals(packed.license)) {
      problems.push("LICENSE differs from the LICENSE at the root");
    }
  }

  const built = [...made].flatMap((source) => [
    `dist/${source}.js`,
    `dist/${source}.d.ts`,
  ]);
  for (const path of [...required, ...built]) {
    if (!found.has(path)) problems.push(`${path} is missing`);
  }
  return problems;
}
