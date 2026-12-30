import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installVsix } from "./check-installed.ts";

let root: string;
let temp: string;

beforeEach(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), "tulis install-")));
  temp = join(root, "temp");
  mkdirSync(join(temp, "extensions"), { recursive: true });
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

/** Installs with a stand-in for VS Code's command line that runs `code`. */
function install(code: string) {
  mkdirSync(join(root, "out"));
  writeFileSync(
    join(root, "out", "cli.js"),
    `const fs = require("node:fs"), args = process.argv.slice(2);
const listing = args.includes("--list-extensions");
${code}`,
  );
  return installVsix({
    program: process.execPath,
    product: join(root, "product.json"),
    vsix: { file: join(root, "a b.vsix"), version: "1.0.0" },
    temp,
  });
}

const INSTALL = `fs.mkdirSync("extensions/tulis-app.tulis-1.0.0", { recursive: true });`;

describe("installVsix", () => {
  it("keeps every start of VS Code in the throwaway folders", async () => {
    vi.stubEnv("VSCODE_CWD", "someone's own");
    const { folder, row } = await install(`${INSTALL}
const env = Object.entries(process.env).filter(([name]) => /^(VSCODE_|COPILOT_HOME$|ELECTRON_RUN_AS_NODE$)/.test(name));
fs.appendFileSync("calls", JSON.stringify({ args, env: Object.fromEntries(env) }) + "\\n");
if (listing) console.log("tulis-app.tulis@1.0.0");`);

    expect(folder).toBe(join(temp, "extensions", "tulis-app.tulis-1.0.0"));
    expect(row.ok).toBe(true);
    const folders = [
      `--user-data-dir=${join(temp, "user-data")}`,
      `--extensions-dir=${join(temp, "extensions")}`,
      `--shared-data-dir=${join(temp, "shared-data")}`,
      `--agent-plugins-dir=${join(temp, "agent-plugins")}`,
    ];
    const env = {
      VSCODE_PORTABLE: temp,
      COPILOT_HOME: join(temp, "copilot"),
      ELECTRON_RUN_AS_NODE: "1",
    };
    const calls = readFileSync(join(temp, "calls"), "utf8").trim().split("\n");
    expect(calls.map((line): unknown => JSON.parse(line))).toEqual([
      {
        args: [...folders, "--install-extension", join(root, "a b.vsix")],
        env,
      },
      { args: [...folders, "--list-extensions", "--show-versions"], env },
    ]);
  });

  it("fails the row when VS Code lists another version", async () => {
    const { row } = await install(
      `${INSTALL} if (listing) console.log("tulis-app.tulis@1.0.0-beta");`,
    );
    expect(row.ok).toBe(false);
  });

  it.each([
    ["VS Code refuses the file", "process.exit(1);", "--install-extension"],
    ["nothing was installed", "", "in one folder"],
    [
      "two copies are there",
      `${INSTALL} fs.mkdirSync("extensions/tulis-app.tulis-0.9.0", { recursive: true });`,
      "in one folder",
    ],
  ])("stops when %s", async (_, code, why) => {
    await expect(install(code)).rejects.toThrow(why);
  });
});
