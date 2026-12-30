// Installs the two tarballs as a user would, then uses them on a small repo.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { field } from "./check-manifest.ts";
import { npmProgram, run, type Program } from "./programs.ts";

/** Without what a surrounding pnpm or git run would pass on. */
function plainEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^(?:npm_|GIT_)/i.test(key)),
  );
}

function page(title: string, heading: string, verb: string): string {
  return `# ${title}\n\n## ${heading}\n\nYou must ${verb} to the server.\n`;
}

/** Six pages in one style, and a new page that breaks it. */
async function makeDocsRepo(folder: string, env: NodeJS.ProcessEnv) {
  const git: Program = { file: "git", first: [] };
  mkdirSync(join(folder, "docs"), { recursive: true });
  for (const part of ["one", "two", "three", "four", "five", "six"]) {
    writeFileSync(
      join(folder, "docs", `${part}.md`),
      page(`Set up part ${part}`, "Before you start", "log in"),
    );
  }
  const identity = [
    "-c",
    "user.name=Package Check",
    "-c",
    "user.email=check@tulis.invalid",
    "-c",
    "commit.gpgsign=false",
  ];
  for (const args of [
    ["init", "--quiet", "--initial-branch=main"],
    ["add", "--", "docs"],
    [...identity, "commit", "--quiet", "--no-verify", "-m", "Add docs"],
  ]) {
    await run(git, args, folder, env);
  }
  writeFileSync(
    join(folder, "docs", "new.md"),
    page("Set Up The New Part", "Before You Start", "login"),
  );
}

/** Throws unless the installed packages work. */
export async function tryInstall(
  temp: string,
  tarballs: readonly string[],
  version: string,
): Promise<void> {
  const env = plainEnv();
  const install = join(temp, "install");
  mkdirSync(install);
  // Keeps npm from looking for a project further up.
  writeFileSync(join(install, "package.json"), '{ "private": true }\n');
  await run(
    npmProgram(process.execPath),
    [
      "install",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--cache",
      join(temp, "npm-cache"),
      "--",
      ...tarballs,
    ],
    install,
    env,
  );

  const cli = join(install, "node_modules", "@tulis-app", "cli");
  const manifest: unknown = JSON.parse(
    readFileSync(join(cli, "package.json"), "utf8"),
  );
  const bin = field(field(manifest, "bin"), "tulis");
  if (typeof bin !== "string") throw new Error("cli installs no tulis command");
  const node: Program = { file: process.execPath, first: [] };
  const repo = join(temp, "repo");
  await makeDocsRepo(repo, env);
  const tulis = (...args: string[]) =>
    run(node, [join(cli, bin), ...args], repo, env);

  if ((await tulis("--version")).trim() !== version) {
    throw new Error(`tulis --version does not print ${version}`);
  }
  const report: unknown = JSON.parse(await tulis("report", "--format", "json"));
  const conventions = field(report, "conventionCount");
  if (typeof conventions !== "number" || conventions === 0) {
    throw new Error("tulis report shows no house style");
  }
  const check: unknown = JSON.parse(
    await tulis("check", "--format", "json", "--", "docs/new.md"),
  );
  const pages: unknown = field(check, "pages");
  const first: unknown = Array.isArray(pages) ? pages[0] : undefined;
  const flags: unknown = field(first, "flags");
  if (!Array.isArray(flags) || flags.length === 0) {
    throw new Error(
      "tulis check flags nothing on a page that breaks the style",
    );
  }
  await run(
    node,
    [
      "--input-type=module",
      "--eval",
      'const pena = await import("@tulis-app/pena");' +
        'if (typeof pena.findGit !== "function") process.exit(1);',
    ],
    install,
    env,
  );
}
