// A setting can quietly weaken the install or hide a known security hole, so
// every change to these must fail here and be looked at by a person.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

/** Folders that hold nothing the repo itself configures. */
const SKIPPED = new Set([".cache", ".git", "dist", "node_modules"]);

// Links are not followed.
function filesUnder(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      return SKIPPED.has(entry.name) ? [] : filesUnder(path);
    }
    return [relative(repoRoot, path).replaceAll("\\", "/")];
  });
}

const files = filesUnder(repoRoot);

function read(path: string): string {
  return readFileSync(join(repoRoot, path), "utf8");
}

describe("the package settings", () => {
  it("are exactly these in pnpm-workspace.yaml", () => {
    expect(parse(read("pnpm-workspace.yaml"))).toStrictEqual({
      packages: ["packages/*"],
      saveExact: true,
      engineStrict: true,
      strictDepBuilds: true,
      allowBuilds: { esbuild: false, "@vscode/vsce-sign": false },
      minimumReleaseAge: 10080,
    });
  });

  it("are not added to by any package.json", () => {
    const manifests = files.filter((path) => /(^|\/)package\.json$/.test(path));
    expect(manifests).toEqual(
      expect.arrayContaining(["package.json", "packages/vscode/package.json"]),
    );
    const withKey = manifests.filter((path) => {
      const manifest: unknown = JSON.parse(read(path));
      return (
        typeof manifest === "object" && manifest !== null && "pnpm" in manifest
      );
    });
    expect(withKey).toEqual([]);
  });

  it("have no other file that pnpm reads them from", () => {
    const others = files.filter((path) =>
      /(^|\/)(\.npmrc|\.pnpmfile\.[cm]js)$/.test(path),
    );
    expect(others).toEqual([]);
  });
});
