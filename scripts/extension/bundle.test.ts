import { execFile } from "node:child_process";
import { readdir, readFile, rm, mkdir, mkdtemp } from "node:fs/promises";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { isBuiltin } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { once } from "node:events";
import { Worker } from "node:worker_threads";
import { resolveGitPath } from "@tulis-app/pena";
import { createTestRepo, type TestRepo } from "@tulis-app/testkit";
import type { Metafile } from "esbuild";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WORKER_LIMITS } from "../bench/worker-client.ts";
import { bundleExtension, REPO_ROOT, type BundleResult } from "./bundle.ts";

const run = promisify(execFile);

const ENGINE_ENTRIES = [
  "analysis-worker.js",
  "editor-worker.js",
  "index.js",
  "prepare-worker.js",
  "spelling-worker.js",
];

const NETWORK_MODULES = [
  "http",
  "https",
  "http2",
  "net",
  "tls",
  "dgram",
  "dns",
  "undici",
];

// What the panel's page must never use: ways to run text as code or read it as
// HTML, and the browser's ways to reach the network.
const FORBIDDEN_IN_SCRIPT: readonly RegExp[] = [
  /\beval\b/,
  /\bFunction\s*\(/,
  /\binnerHTML\b/,
  /\bouterHTML\b/,
  /\binsertAdjacentHTML\b/,
  /\bdocument\.write/,
  /\bfetch\b/,
  /\bXMLHttpRequest\b/,
  /\bWebSocket\b/,
  /\bEventSource\b/,
  /\bsendBeacon\b/,
  /\bRTCPeerConnection\b/,
  /\bimportScripts\b/,
];

// The ways a style sheet can load things from elsewhere.
const FORBIDDEN_IN_STYLES: readonly RegExp[] = [
  /url\(/i,
  /@import/i,
  /image-set\(/i,
];

// Members of `process` that load native code or built-ins with no import.
// built-code.test.ts finds them on `process` itself; this also finds them on a
// copy of it.
const HIDDEN_LOADERS: readonly RegExp[] = [
  /\bdlopen\b/,
  /\b_linkedBinding\b/,
  /\.\s*binding\s*\(/,
];

/** The built-ins that start programs or run text as code. */
const RUNS_CODE =
  /^(?:node:)?(?:child_process|cluster|inspector|module|repl|vm|worker_threads)(?:\/|$)/;

function matching(patterns: readonly RegExp[], text: string): string[] {
  return patterns.filter((p) => p.test(text)).map((p) => p.source);
}

function isNetworkModule(name: string): boolean {
  const [base = ""] = name.replace(/^node:/, "").split("/");
  return NETWORK_MODULES.includes(base);
}

let temp: string;
let outDir: string;
let result: BundleResult;

beforeAll(async () => {
  temp = realpathSync.native(await mkdtemp(join(tmpdir(), "tulis-bundle-")));
  outDir = join(temp, "dist");
  result = await bundleExtension({ outDir });
});

afterAll(async () => {
  await rm(temp, { recursive: true, force: true });
});

function everyBuild(): Metafile[] {
  const { extension, engine, panel, report } = result;
  return [extension, engine, panel, report];
}

/** The built files of one build, as absolute paths. */
function outputsOf(metafile: Metafile) {
  return Object.entries(metafile.outputs).map(([path, output]) => ({
    path: resolve(REPO_ROOT, path),
    inputs: Object.keys(output.inputs),
    imports: output.imports,
  }));
}

describe("the built files", () => {
  it("are the starter, the engine, Tulis's own pages, the word list and the licences", async () => {
    expect((await readdir(outDir)).sort()).toEqual([
      "bundle",
      "seeds",
      "third-party-licenses.txt",
    ]);
    expect((await readdir(join(outDir, "bundle"))).sort()).toEqual([
      "engine",
      "extension.js",
      "panel",
      "report",
    ]);
    for (const page of ["panel", "report"]) {
      expect((await readdir(join(outDir, "bundle", page))).sort()).toEqual([
        `${page}.css`,
        `${page}.js`,
      ]);
    }
    const engine = await readdir(join(outDir, "bundle", "engine"), {
      withFileTypes: true,
    });
    expect(engine.filter((entry) => !entry.isFile())).toEqual([]);
    const entries = engine
      .map((entry) => entry.name)
      .filter((name) => !/^chunk-[A-Z0-9]+\.js$/.test(name));
    expect(entries.sort()).toEqual(ENGINE_ENTRIES);
    expect(await readdir(join(outDir, "seeds"))).toEqual(["variants.yaml"]);
  });

  it("hold the word list byte for byte", async () => {
    const source = await readFile(
      join(REPO_ROOT, "packages", "pena", "seeds", "variants.yaml"),
    );
    const copy = await readFile(join(outDir, "seeds", "variants.yaml"));
    expect(copy.equals(source)).toBe(true);
  });

  it("hold the licence texts of the packed packages", async () => {
    const text = await readFile(
      join(outDir, "third-party-licenses.txt"),
      "utf8",
    );
    expect(text).toMatch(/^yaml \d+\.\d+\.\d+\nLicence: ISC$/m);
    expect(text).toContain("format 0.2.2\nLicence: MIT\n\nMIT License");
    expect(text).toContain("Copyright 2010 - 2014 Sami Samhuri");
    expect(text).toContain("Copyright (c) 2017 Bruno Roberto");
    expect(text).not.toContain("\r");
    expect(text).not.toContain(resolve(REPO_ROOT));
  });

  it("hold the panel's styles byte for byte", async () => {
    const source = await readFile(
      join(REPO_ROOT, "packages", "vscode", "src", "panel", "panel.css"),
    );
    const copy = await readFile(join(outDir, "bundle", "panel", "panel.css"));
    expect(copy.equals(source)).toBe(true);
  });

  it("pack the panel's script from its own folder, with no imports left", () => {
    const [script, ...others] = outputsOf(result.panel);
    expect(others).toEqual([]);
    expect(script?.path).toBe(join(outDir, "bundle", "panel", "panel.js"));
    expect(script?.imports).toEqual([]);
    const inputs = Object.keys(result.panel.inputs);
    expect(inputs).toContain("packages/vscode/src/panel/panel.ts");
    expect(
      inputs.filter((path) => !path.startsWith("packages/vscode/src/panel/")),
    ).toEqual([]);
  });

  it("do the same for the report's page", async () => {
    const source = await readFile(
      join(REPO_ROOT, "packages", "vscode", "src", "report", "report.css"),
    );
    const copy = await readFile(join(outDir, "bundle", "report", "report.css"));
    expect(copy.equals(source)).toBe(true);
    const [script, ...others] = outputsOf(result.report);
    expect(others).toEqual([]);
    expect(script?.imports).toEqual([]);
    expect(
      Object.keys(result.report.inputs).filter(
        (path) => !path.startsWith("packages/vscode/src/report/"),
      ),
    ).toEqual([]);
    const file = join(outDir, "bundle", "report", "report.js");
    const packed = await readFile(file, "utf8");
    expect(packed).toMatch(/^(?:"use strict";\s*)?\(\(\) => \{/);
    expect(matching(FORBIDDEN_IN_SCRIPT, packed)).toEqual([]);
    expect(matching(FORBIDDEN_IN_STYLES, copy.toString("utf8"))).toEqual([]);
  });

  it("can tell when a script or a style sheet does what the panel must not", () => {
    const planted = [
      "eval(a)",
      "new Function(a)",
      "a.innerHTML = b",
      'a["outerHTML"] = b',
      "a.insertAdjacentHTML(b, c)",
      "document.write(a)",
      "document.writeln(a)",
      "fetch(a)",
      "new XMLHttpRequest()",
      "new WebSocket(a)",
      "new EventSource(a)",
      "navigator.sendBeacon(a)",
      "new RTCPeerConnection()",
      "importScripts(a)",
    ];
    for (const text of planted) {
      expect(matching(FORBIDDEN_IN_SCRIPT, text), text).not.toEqual([]);
    }
    const plantedStyles = [
      "a { background: URL(b.png) }",
      '@import "b.css";',
      'a { background: image-set("b.png" 1x) }',
    ];
    for (const text of plantedStyles) {
      expect(matching(FORBIDDEN_IN_STYLES, text), text).not.toEqual([]);
    }
  });

  it("wrap the panel's script, so its names stay out of the page", async () => {
    const file = join(outDir, "bundle", "panel", "panel.js");
    const script = await readFile(file, "utf8");
    expect(script).toMatch(/^(?:"use strict";\s*)?\(\(\) => \{/);
    expect(script.trimEnd().endsWith("})();")).toBe(true);
  });

  it("keep the panel from running text, reading HTML or loading anything", async () => {
    const folder = join(outDir, "bundle", "panel");
    const script = await readFile(join(folder, "panel.js"), "utf8");
    const styles = await readFile(join(folder, "panel.css"), "utf8");
    expect(matching(FORBIDDEN_IN_SCRIPT, script)).toEqual([]);
    expect(matching(FORBIDDEN_IN_STYLES, styles)).toEqual([]);
  });

  it("start the worker with the same memory limits as the speed test", async () => {
    const file = join(outDir, "bundle", "extension.js");
    const starter = await readFile(file, "utf8");
    expect(starter).toMatch(
      /new Worker\(new URL\("\.\/engine\/editor-worker\.js"[^;]*resourceLimits: WORKER_LIMITS\b/,
    );
    const packed = /var WORKER_LIMITS = Object\.freeze\((\{[^}]*\})\)/.exec(
      starter,
    )?.[1];
    const benched = Object.entries(WORKER_LIMITS).map(
      ([name, value]) => `${name}:${String(value)}`,
    );
    expect(packed?.replace(/\s/g, "")).toBe(`{${benched.join(",")}}`);
  });

  it("keep the engine out of the starter", () => {
    const [starter, ...others] = outputsOf(result.extension);
    expect(others).toEqual([]);
    expect(starter?.path).toBe(join(outDir, "bundle", "extension.js"));
    const inputs = starter?.inputs ?? [];
    expect(inputs).toContain("packages/vscode/src/extension.ts");
    const unwanted = inputs.filter(
      (path) =>
        !path.startsWith("packages/vscode/src/") ||
        /\/test-support\/|\.test\.ts$/.test(path),
    );
    expect(unwanted).toEqual([]);
    expect(inputs).not.toContain("packages/vscode/src/panel/panel.ts");
    expect(
      inputs.filter((path) => /folder-indexer|editor-worker/.test(path)),
    ).toEqual([]);
    const imported = starter?.imports.map((entry) => entry.path) ?? [];
    expect([...new Set(imported)].sort()).toEqual([
      "node:path",
      "node:worker_threads",
      "vscode",
    ]);
  });

  it("have engine files that import only Node built-ins and each other", () => {
    const outputs = outputsOf(result.engine);
    const files = new Set(outputs.map((output) => output.path));
    const imports = outputs.flatMap((output) => output.imports);
    expect(imports.length).toBeGreaterThan(0);
    const outside = imports.filter((entry) =>
      entry.external === true
        ? !isBuiltin(entry.path)
        : !files.has(resolve(REPO_ROOT, entry.path)),
    );
    expect(outside).toEqual([]);
  });

  it("pack the engine from its source, not from an earlier build", () => {
    const fromEngine = Object.keys(result.engine.inputs).filter((path) =>
      path.startsWith("packages/pena/"),
    );
    expect(fromEngine).toContain("packages/pena/src/index.ts");
    expect(
      fromEngine.filter((path) => !path.startsWith("packages/pena/src/")),
    ).toEqual([]);
  });

  it("neither import nor bundle a network module", () => {
    const found: string[] = [];
    for (const metafile of everyBuild()) {
      const imports = [
        ...Object.values(metafile.inputs),
        ...Object.values(metafile.outputs),
      ].flatMap((file) => file.imports);
      expect(Object.keys(metafile.inputs).length).toBeGreaterThan(0);
      for (const { path } of imports) {
        if (isNetworkModule(path)) found.push(path);
      }
      for (const input of Object.keys(metafile.inputs)) {
        if (/node_modules\/undici\//.test(input)) found.push(input);
      }
    }
    expect(found).toEqual([]);
  });

  it("load nothing through a copy of process", async () => {
    const scripts = everyBuild()
      .flatMap(outputsOf)
      .map(({ path }) => path)
      .filter((path) => path.endsWith(".js"));
    expect(scripts.length).toBeGreaterThan(ENGINE_ENTRIES.length);
    for (const path of scripts) {
      const text = await readFile(path, "utf8");
      expect(matching(HIDDEN_LOADERS, text), path).toEqual([]);
    }
  });

  // Dependencies are packed too. built-code.test.ts reads what the packed code
  // does; this names each file, workers included.
  it("start programs or run text as code only in these files", () => {
    const found = everyBuild().flatMap((metafile) =>
      Object.entries(metafile.inputs).flatMap(([input, { imports }]) =>
        imports
          .filter(({ path }) => RUNS_CODE.test(path))
          .map(({ path }) => `${input} ${path}`),
      ),
    );
    expect([...new Set(found)].sort()).toEqual([
      "packages/pena/src/discovery/spelling-counter.ts node:worker_threads",
      "packages/pena/src/discovery/spelling-worker.ts node:worker_threads",
      "packages/pena/src/git/find-git.ts node:child_process",
      "packages/pena/src/git/git-runner.ts node:child_process",
      "packages/pena/src/indexer/analysis-worker.ts node:worker_threads",
      "packages/pena/src/indexer/doc-analyser.ts node:worker_threads",
      "packages/pena/src/prepare/doc-preparer.ts node:worker_threads",
      "packages/pena/src/prepare/prepare-worker.ts node:worker_threads",
      "packages/pena/src/prepare/time-limit.ts node:vm",
      "packages/vscode/src/extension.ts node:worker_threads",
      "packages/vscode/src/worker/editor-worker.ts node:worker_threads",
    ]);
  });
});

// Run by a plain Node process outside the repo, so it can only use what was
// built. It prints one line of JSON.
const PROBE = `
import { pathToFileURL } from "node:url";
import { join } from "node:path";

const [engineDir, repoDir] = process.argv.slice(2);
const engine = await import(pathToFileURL(join(engineDir, "index.js")).href);

const groups = await engine.loadSeedGroups();
const runner = engine.createGitRunner(await engine.findGit(), repoDir);
const config = engine.DEFAULT_CONFIG;
const index = await engine.buildIndex({ runner, config, groups });

const preparer = engine.createDocPreparer();
const prepared = await preparer.prepare("# Title\\n\\nOpen the file.\\n", "markdown");
await preparer.close();

const spellings = await engine.collectRepoSpellings({
  runner,
  config,
  repo: "sample",
});

console.log(JSON.stringify({
  groups: groups.length,
  outcomes: index.docs.map((doc) => doc.outcome),
  prepared: prepared.kind,
  spelled: spellings.docsCounted,
  notSpelled: [...spellings.skipped],
}));
`;

async function repoWithPages(count: number): Promise<TestRepo> {
  const repo = await createTestRepo();
  const files: Record<string, string> = {};
  for (let i = 1; i <= count; i += 1) {
    files[`docs/page-${String(i)}.md`] =
      `# Set up page ${String(i)}\n\nSign in to the dashboard.\n`;
  }
  await repo.commit({ message: "Add docs", files });
  return repo;
}

describe("the packed engine", () => {
  let repo: TestRepo | undefined;

  afterAll(() => {
    repo?.cleanup();
  });

  it("loads the word list, indexes a repo and starts its workers", async () => {
    repo = await repoWithPages(5);
    const work = join(temp, "probe");
    await mkdir(work);
    const probe = join(work, "probe.mjs");
    writeFileSync(probe, PROBE);

    const env = { ...process.env, NODE_OPTIONS: "", NODE_PATH: "" };
    const { stdout } = await run(
      process.execPath,
      ["--", probe, join(outDir, "bundle", "engine"), repo.dir],
      { cwd: work, env, timeout: 60_000 },
    );

    const report: unknown = JSON.parse(stdout);
    expect(report).toEqual({
      groups: expect.any(Number) as unknown,
      outcomes: Array<string>(5).fill("analysed"),
      prepared: "prepared",
      spelled: 5,
      notSpelled: [],
    });
    expect(report).not.toHaveProperty("groups", 0);
  }, 90_000);
});

function startEditorWorker(workerData: unknown): Worker {
  const file = join(outDir, "bundle", "engine", "editor-worker.js");
  // No options from the test runner: the packed file must run on its own.
  return new Worker(file, { workerData, execArgv: [] });
}

/**
 * Whether the process is still doing anything. One that has ended keeps its
 * number until it is collected, and a stopped worker can't collect it, so
 * asking whether the number exists is not enough.
 */
async function isRunning(pid: number): Promise<boolean> {
  try {
    const { stdout } = await run("ps", ["-o", "stat=", "-p", String(pid)]);
    return !stdout.trim().startsWith("Z");
  } catch {
    return false;
  }
}

async function stillRunning(pids: readonly number[]): Promise<number[]> {
  const running = await Promise.all(pids.map(isRunning));
  return pids.filter((_pid, i) => running[i]);
}

async function until(done: () => boolean | Promise<boolean>): Promise<void> {
  for (let i = 0; i < 400 && !(await done()); i += 1) await sleep(25);
}

describe("the packed worker", () => {
  let repo: TestRepo;

  beforeAll(async () => {
    repo = await repoWithPages(5);
  });

  afterAll(() => {
    repo.cleanup();
  });

  it("indexes a folder it is asked about", async () => {
    const worker = startEditorWorker({ gitPath: undefined });
    try {
      const messages: unknown[] = [];
      worker.on("message", (message: unknown) => {
        messages.push(message);
      });
      worker.postMessage({ kind: "index", id: 7, folder: repo.dir });
      await until(() => JSON.stringify(messages).includes("index-reply"));
      // How far it has got comes first, and the answer last.
      expect(messages[0]).toEqual({
        kind: "index-progress",
        id: 7,
        done: 0,
        total: 5,
      });
      expect(messages.at(-1)).toEqual({
        kind: "index-reply",
        id: 7,
        outcome: {
          kind: "indexed",
          docs: 5,
          conventions: expect.any(Number) as unknown,
          ms: expect.any(Number) as unknown,
          tooFewDocs: undefined,
          shallow: false,
        },
      });
    } finally {
      await worker.terminate();
    }
  });

  it("fails to start when its setup is wrong", async () => {
    const worker = startEditorWorker({ gitPath: 5 });
    try {
      await expect(once(worker, "message")).rejects.toThrow(
        "not started the way it expects",
      );
    } finally {
      await worker.terminate();
    }
  });

  // Windows refuses to delete a folder that a running program works in, so a
  // git left behind would keep the repo there.
  it.runIf(process.platform === "win32")(
    "lets its folder be deleted when stopped during an index",
    async () => {
      // Enough pages that reading them takes a while.
      const fresh = await repoWithPages(400);
      const worker = startEditorWorker({ gitPath: undefined });
      try {
        const messages: unknown[] = [];
        worker.on("message", (message: unknown) => {
          messages.push(message);
        });
        worker.postMessage({ kind: "index", id: 1, folder: fresh.dir });
        await until(() => messages.length > 0);

        await worker.terminate();

        expect(messages[0]).toMatchObject({ kind: "index-progress", done: 0 });
        expect(JSON.stringify(messages)).not.toContain("index-reply");
        const deadline = Date.now() + 5000;
        while (existsSync(fresh.dir) && Date.now() < deadline) {
          try {
            await rm(fresh.dir, { recursive: true, force: true });
          } catch {
            await sleep(100);
          }
        }
        expect(existsSync(fresh.dir)).toBe(false);
      } finally {
        await worker.terminate();
        try {
          fresh.cleanup();
        } catch {
          // A folder that is still held has already failed the test.
        }
      }
    },
    90_000,
  );

  // The stand-in for git is a POSIX shell script.
  it.skipIf(process.platform === "win32")(
    "leaves no git process behind when stopped during an index",
    async () => {
      const pids = join(temp, "git-pids");
      const waiting = join(temp, "git-waiting");
      const program = join(temp, "slow-git");
      // Notes each process, then runs the real git in that same process. The
      // long-lived file reader is swapped for one that never answers, so the
      // index is certain to be under way when the worker is stopped. Like git,
      // it ends only when what feeds it is closed.
      writeFileSync(
        program,
        [
          "#!/bin/sh",
          `if [ "$1" = "--version" ]; then exec '${resolveGitPath()}' "$@"; fi`,
          `echo $$ >> '${pids}'`,
          'case " $* " in',
          `  *" cat-file --batch "*) echo $$ > '${waiting}'; exec cat > /dev/null ;;`,
          "esac",
          `exec '${resolveGitPath()}' "$@"`,
          "",
        ].join("\n"),
        { mode: 0o755 },
      );
      const fresh = await repoWithPages(5);
      const worker = startEditorWorker({ gitPath: program });
      let started: number[] = [];
      try {
        let replied = false;
        worker.on("message", (message: unknown) => {
          // Progress is not the answer.
          if (JSON.stringify(message).includes("index-reply")) replied = true;
        });
        worker.postMessage({ kind: "index", id: 1, folder: fresh.dir });
        const reader = (): number =>
          existsSync(waiting) ? Number(readFileSync(waiting, "utf8")) : 0;
        await until(() => reader() > 0);
        const readerPid = reader();
        expect(readerPid).toBeGreaterThan(0);
        expect(await isRunning(readerPid)).toBe(true);
        expect(replied).toBe(false);

        await worker.terminate();

        started = readFileSync(pids, "utf8").trim().split("\n").map(Number);
        expect(started).toContain(readerPid);
        await until(async () => (await stillRunning(started)).length === 0);
        expect(await stillRunning(started)).toEqual([]);
      } finally {
        await worker.terminate();
        for (const pid of await stillRunning(started)) {
          process.kill(pid, "SIGKILL");
        }
        fresh.cleanup();
      }
    },
  );
});

describe("a second build", () => {
  it("removes old files from its own folders only", async () => {
    const stale = [
      join(outDir, "bundle", "engine", "old.js"),
      join(outDir, "bundle", "panel", "old.js"),
      join(outDir, "seeds", "old.yaml"),
    ];
    const beside = join(outDir, "keep.txt");
    for (const path of [...stale, beside]) writeFileSync(path, "old");

    await bundleExtension({ outDir });

    const left = await readdir(outDir, { recursive: true });
    expect(left.filter((name) => /old\./.test(name))).toEqual([]);
    expect(await readFile(beside, "utf8")).toBe("old");
  });

  it("removes a link in place of its folder, not what the link leads to", async () => {
    const linkedOut = join(temp, "linked-out");
    const elsewhere = join(temp, "elsewhere");
    mkdirSync(linkedOut);
    mkdirSync(elsewhere);
    writeFileSync(join(elsewhere, "mine.txt"), "mine");
    for (const name of ["bundle", "seeds"]) {
      symlinkSync(elsewhere, join(linkedOut, name), "junction");
    }

    await bundleExtension({ outDir: linkedOut });

    expect(await readdir(elsewhere)).toEqual(["mine.txt"]);
    for (const name of ["bundle", "seeds"]) {
      expect(lstatSync(join(linkedOut, name)).isDirectory()).toBe(true);
    }
  });
});
