import { describe, expect, it } from "vitest";
import { findManifestProblems } from "./check-manifest.ts";

const pena = { version: "1.0.0", dependencies: { diff: "9.0.0" } };
const cli = {
  version: "1.0.0",
  dependencies: { "@tulis-app/pena": "1.0.0" },
};

describe("findManifestProblems", () => {
  it("accepts two packages that are ready", () => {
    expect(findManifestProblems(pena, cli)).toEqual([]);
  });

  it.each([
    ["a part of a version", { version: "1.0" }, "not a full version number"],
    ["no release version", { version: "0.0.0" }, "still 0.0.0"],
    ["the private mark", { private: false }, 'says "private"'],
    ["a script", { scripts: { postinstall: "node x.js" } }, "has scripts"],
    ["a workspace link", { note: "workspace:*" }, 'still says "workspace:"'],
  ])("refuses %s", (_, change, why) => {
    expect(findManifestProblems({ ...pena, ...change }, cli)).toContainEqual(
      expect.stringContaining(why),
    );
  });

  it("refuses a version range in any list of dependencies", () => {
    const yaml = "^2.9.1";
    const ranges = {
      dependencies: { yaml },
      devDependencies: { yaml },
      peerDependencies: { yaml },
      optionalDependencies: { yaml },
    };
    expect(findManifestProblems({ ...pena, ...ranges }, cli)).toEqual(
      Object.keys(ranges).map(
        (key) => `pena: yaml in ${key} is not an exact version`,
      ),
    );
  });

  it("refuses two different versions", () => {
    expect(findManifestProblems(pena, { ...cli, version: "1.0.1" })).toContain(
      "the two versions are not the same",
    );
  });

  it("refuses a command line tool that uses another pena", () => {
    const other = { ...cli, dependencies: { "@tulis-app/pena": "0.9.0" } };
    expect(findManifestProblems(pena, other)).toEqual([
      "cli does not depend on exactly this version of pena",
    ]);
  });
});
