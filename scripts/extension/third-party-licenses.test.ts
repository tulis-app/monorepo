import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Metafile } from "esbuild";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  thirdPartyLicences,
  type SuppliedText,
} from "./third-party-licenses.ts";

let root: string;

beforeEach(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), "tulis-licences-")));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function write(path: string, text: string): void {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

/** Makes a package the way pnpm lays it out, and gives its folder. */
function addPackage(
  name: string,
  version: string,
  files: Record<string, string>,
  fields: object = { license: "MIT" },
): string {
  const key = `${name.replace("/", "+")}@${version}`;
  const dir = `node_modules/.pnpm/${key}/node_modules/${name}`;
  write(
    `${dir}/package.json`,
    JSON.stringify({ name, version, ...fields }, null, 2),
  );
  for (const [file, text] of Object.entries(files)) {
    write(`${dir}/${file}`, text);
  }
  return dir;
}

function metafile(...inputs: string[]): Metafile {
  return {
    inputs: Object.fromEntries(
      inputs.map((path) => [path, { bytes: 0, imports: [] }]),
    ),
    outputs: {},
  };
}

const NONE = new Map<string, SuppliedText>();

describe("the licence file", () => {
  it("lists each package and version once, sorted, with its texts", async () => {
    const old = addPackage("twice", "1.0.0", { license: "Old text\n" });
    const next = addPackage("twice", "2.0.0", { LICENCE: "New text\n" });
    const scoped = addPackage(
      "@a/scoped",
      "3.0.0",
      { "LICENSE.md": "\uFEFFScoped\r\ntext\r\n", NOTICE: "A notice\r\n" },
      { licenses: [{ type: "ISC" }] },
    );
    // Its folder sorts after the one above, its name before it.
    const first = addPackage("@a-b/c", "1.0.0", { COPYING: "First text" });

    const text = await thirdPartyLicences(
      [
        metafile(`${next}/a.js`, `${old}/a.js`, "packages/ours/a.ts"),
        metafile(`${old}/a.js`, `${old}/lib/b.js`, `${scoped}/index.js`),
        metafile(`${first}/a.js`),
      ],
      { root, supplied: NONE },
    );

    const line = "-".repeat(72);
    expect(text).toBe(
      [
        "Third-party code packed into Tulis for VS Code.",
        "@a-b/c 1.0.0\nLicence: MIT\n\nFirst text",
        "@a/scoped 3.0.0\nLicence: ISC\n\nScoped\ntext\n\nA notice",
        "twice 1.0.0\nLicence: MIT\n\nOld text",
        "twice 2.0.0\nLicence: MIT\n\nNew text\n",
      ].join(`\n\n${line}\n\n`),
    );
  });

  it("fails for a package with no licence text", async () => {
    const bare = addPackage("bare", "1.0.0", {
      NOTICE: "Only a notice",
      "license.js": "export {};",
      LICENSE: "\n",
    });

    await expect(
      thirdPartyLicences([metafile(`${bare}/a.js`)], { root, supplied: NONE }),
    ).rejects.toThrow("no licence text: bare@1.0.0 (declared licence: MIT)");
  });

  it.each([
    ["ThirdPartyNotices.txt", true],
    ["THIRD-PARTY-NOTICES", true],
    ["thirdpartynotices.md", true],
    ["ThirdPartyNotice.txt", true],
    ["THIRD-PARTY-LICENSE", true],
    ["LICENSE-zlib", true],
    ["LICENSE.LIBCXX", true],
    ["Licence-vendored.txt", true],
    ["ThirdPartyNotices.js", false],
    ["LICENSE-header.ts", false],
    ["license-list.json", false],
  ])("takes %s along: %s", async (file, taken) => {
    const dir = addPackage("more", "1.0.0", {
      LICENSE: "Own text",
      [file]: "Further text",
    });

    const text = await thirdPartyLicences([metafile(`${dir}/a.js`)], {
      root,
      supplied: NONE,
    });

    expect(text.includes("Further text")).toBe(taken);
  });

  it("uses a supplied text only for that version, and refuses a stale one", async () => {
    const bare = addPackage("bare", "1.0.0", {});
    const own = addPackage("own", "1.0.0", { LICENSE: "Own text" });
    write("supplied.txt", "Supplied\r\ntext\r\n");
    write("taken.txt", "Taken text");
    const path = { file: join(root, "supplied.txt") };
    const taken = { file: join(root, "taken.txt"), covers: "For taken code." };
    const builds = [metafile(`${bare}/a.js`, `${own}/a.js`)];

    const text = await thirdPartyLicences(builds, {
      root,
      supplied: new Map([
        ["bare@1.0.0", path],
        ["own@1.0.0", path],
      ]),
    });
    const added = await thirdPartyLicences(builds, {
      root,
      supplied: new Map([
        ["bare@1.0.0", path],
        ["own@1.0.0", taken],
      ]),
    });
    expect(added).toContain("Own text\n\nFor taken code.\n\nTaken text");
    expect(text).toContain("bare 1.0.0\nLicence: MIT\n\nSupplied\ntext\n");
    expect(text).toContain("Own text");
    expect(text.split("Supplied")).toHaveLength(2);

    await expect(
      thirdPartyLicences(builds, {
        root,
        supplied: new Map([
          ["bare@1.0.0", path],
          ["own@0.9.0", taken],
        ]),
      }),
    ).rejects.toThrow("no longer packed: own@0.9.0.");
  });

  it("reads only small, plain files of packages inside node_modules", async () => {
    const large = addPackage("large", "1.0.0", {
      LICENSE: "a".repeat(256 * 1024 + 1),
    });
    const folder = addPackage("folder", "1.0.0", { "LICENSE/a": "text" });
    write("outside/package.json", '{"name":"out","version":"1.0.0"}');
    write("outside/LICENSE", "Outside text");
    symlinkSync(
      join(root, "outside"),
      join(root, "node_modules", "out"),
      "junction",
    );
    const run = (dir: string) =>
      thirdPartyLicences([metafile(`${dir}/a.js`)], { root, supplied: NONE });

    await expect(run(large)).rejects.toThrow("is too large");
    await expect(run(folder)).rejects.toThrow("is not a plain file");
    await expect(run("node_modules/out")).rejects.toThrow(
      "is not inside node_modules",
    );
  });

  // A link to a file needs admin rights on Windows.
  it.skipIf(process.platform === "win32")(
    "does not follow a licence file that is a link",
    async () => {
      const linked = addPackage("linked", "1.0.0", {});
      write("private.txt", "Private text");
      symlinkSync(join(root, "private.txt"), join(root, linked, "LICENSE"));

      await expect(
        thirdPartyLicences([metafile(`${linked}/a.js`)], {
          root,
          supplied: NONE,
        }),
      ).rejects.toThrow("LICENSE of linked@1.0.0 is not a plain file");
    },
  );
});
