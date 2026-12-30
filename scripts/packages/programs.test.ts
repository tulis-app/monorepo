import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { npmProgram, pnpmProgram } from "./programs.ts";

describe("starting pnpm and npm without a shell", () => {
  it("runs pnpm as itself or through Node, never a .cmd file", () => {
    expect(pnpmProgram("/p/pnpm-native", "node")).toEqual({
      file: "/p/pnpm-native",
      first: [],
    });
    expect(pnpmProgram("/p/pnpm.mjs", "node")).toEqual({
      file: "node",
      first: ["/p/pnpm.mjs"],
    });
    for (const path of ["C:\\p\\pnpm.cmd", undefined]) {
      expect(() => pnpmProgram(path, "node")).toThrow("pnpm check:packages");
    }
  });

  it("finds npm where Windows and other systems keep it", () => {
    const node = join("node", "bin", "node");
    const npm = join("node_modules", "npm", "bin", "npm-cli.js");
    for (const kept of [join("node", "bin", npm), join("node", "lib", npm)]) {
      expect(npmProgram(node, (path) => path === kept).first).toEqual([kept]);
    }
    expect(() => npmProgram(node, () => false)).toThrow("npm");
  });
});
