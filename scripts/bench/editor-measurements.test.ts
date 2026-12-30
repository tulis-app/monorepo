import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildIndex } from "@tulis-app/pena";
import { createTestRepo, type TestRepo } from "@tulis-app/testkit";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  createEditorCacheMeasurement,
  createEditorFirstMeasurement,
  createEditorIndexAgainMeasurement,
  createEditorHistoryCheckMeasurement,
  createEditorMemoryMeasurement,
  createEditorRefreshMeasurement,
  createEditorSessionMemoryMeasurement,
  createEditorValidateMeasurement,
  type EditorOptions,
} from "./editor-measurements.ts";
import { createFreshMeasurement } from "./fresh-measurement.ts";
import { runMeasurement } from "./harness.ts";
import { createStandIns } from "./stand-in-worker.ts";

/** The real engine, run from its source. */
const ENGINE = fileURLToPath(
  new URL("../../packages/vscode/src/worker/editor-worker.ts", import.meta.url),
);
/** These start real engines and git, which takes seconds on a busy machine. */
const SLOW = { timeout: 120_000 };
const PAGE_SIZE = { minLines: 20, maxLines: 40 };

// The throwaway copies go in a folder of our own, so that leftovers show.
const temp = mkdtempSync(join(tmpdir(), "editor-bench-test-"));
const TEMP_NAMES = ["TMPDIR", "TEMP", "TMP"] as const;
const before = TEMP_NAMES.map((name) => process.env[name]);

const standIns = createStandIns();
let repo: TestRepo;

function page(number: number): string {
  const lines = [`# Guide ${String(number)}`, ""];
  for (let i = 0; i < 12; i++) {
    lines.push(`Sign in to the website to read part ${String(i)}.`, "");
  }
  return lines.join("\n");
}

beforeAll(async () => {
  repo = await createTestRepo();
  const files: Record<string, string> = {};
  for (let i = 0; i < 8; i++) {
    files[`docs/guide-${String(i)}.md`] = page(i);
  }
  await repo.commit({ message: "docs", files });
  for (const name of TEMP_NAMES) {
    process.env[name] = temp;
  }
});

afterEach(() => {
  // Every measurement deletes its copy, also when it fails.
  expect(
    readdirSync(temp).filter((name) => name.startsWith("tulis-bench-")),
  ).toEqual([]);
  standIns.removeAll();
});

afterAll(() => {
  TEMP_NAMES.forEach((name, i) => {
    const value = before[i];
    if (value === undefined) {
      Reflect.deleteProperty(process.env, name);
    } else {
      process.env[name] = value;
    }
  });
  repo.cleanup();
  rmSync(temp, { recursive: true, force: true });
});

function textOf(value: unknown, key: string): string {
  if (typeof value !== "object" || value === null) {
    return "";
  }
  const found: unknown = new Map(Object.entries(value)).get(key);
  return typeof found === "string" ? found : "";
}

const kindOf = (value: unknown): string => textOf(value, "kind");

function options(bundlePath = ENGINE): EditorOptions {
  return {
    name: "editor-tiny",
    description: "A tiny run.",
    corpusDir: repo.dir,
    configYaml: 'version: 1\ninclude:\n  - "docs/**/*.md"\n',
    bundlePath,
    target: { of: "max", limit: 60_000 },
  };
}

/**
 * A stand-in that answers every request well, with `flags` flags on each page.
 * `onIndex` and `onPairs` run before those answers. With `skipOne`, the first
 * page is not checked.
 */
function engine(
  flags: number,
  onIndex = "",
  onPairs = "",
  skipOne = false,
): string {
  return standIns.write(`
    const { id, kind, folder } = message;
    const history = path.join(folder, ".git", "tulis", "cache");
    const writeHistory = () => {
      fs.mkdirSync(history, { recursive: true });
      fs.writeFileSync(path.join(history, "history.json"), "{}");
    };
    const writePairs = () => {
      fs.mkdirSync(history, { recursive: true });
      fs.writeFileSync(path.join(history, "..", "pending.json"), "{}");
    };
    let outcome;
    if (kind === "index") {
      ${onIndex}
      outcome = { kind: "indexed", docs: 8 };
    } else if (kind === "check") {
      outcome = message.file.endsWith("guide-0.md") && ${String(skipOne)}
        ? { kind: "not-checked", reason: { kind: "time-limit" } }
        : { kind: "checked", flags: Array(${String(flags)}).fill(0) };
    } else {
      ${onPairs}
      outcome = { kind: "found" };
    }
    port.postMessage({ id, outcome });
  `);
}

const validate = (bundlePath?: string) =>
  createEditorValidateMeasurement({
    ...options(bundlePath),
    docsFolder: "docs",
    pageSize: PAGE_SIZE,
    runs: 3,
    whole: false,
  });

const duringHistory = (bundlePath: string) =>
  createEditorHistoryCheckMeasurement({
    ...options(bundlePath),
    docsFolder: "docs",
    pageSize: PAGE_SIZE,
    runs: 3,
  });

const refresh = (bundlePath?: string) =>
  createEditorRefreshMeasurement({
    ...options(bundlePath),
    docsFolder: "docs",
    runs: 2,
    docsPerPull: 3,
  });

describe("editor measurements with the real engine", () => {
  it("builds a first index in a new worker each run", SLOW, async () => {
    const result = await runMeasurement(
      createEditorFirstMeasurement({ ...options(), runs: 2 }),
    );
    expect(result.timing.runs).toBe(2);
  });

  it("measures the size of the saved data", SLOW, async () => {
    const result = await runMeasurement(
      createEditorCacheMeasurement({
        ...options(),
        target: { of: "size", limit: 1024 * 1024 },
      }),
    );
    expect(result.sizeBytes).toBeGreaterThan(0);
    expect(result.sizeBytes).toBeLessThan(1024 * 1024);
  });

  it("goes on until past edits and word pairs are done", SLOW, async () => {
    const result = await runMeasurement(
      createEditorMemoryMeasurement(options()),
    );
    expect(result.timing.runs).toBe(1);
    expect(result.sizeBytes).toBeUndefined();
  });

  it("times an index request when nothing changed", SLOW, async () => {
    const result = await runMeasurement(
      createEditorIndexAgainMeasurement({ ...options(), runs: 2 }),
    );
    expect(result.timing.runs).toBe(2);
  });

  it("sees the index change after each pull", SLOW, async () => {
    const result = await runMeasurement(refresh());
    expect(result.timing.runs).toBe(2);
    // The doc set itself is left as it was.
    expect(await repo.git(["status", "--porcelain"])).toBe("");
  });

  it("flags the edited pages it checks", SLOW, async () => {
    const result = await runMeasurement(validate());
    expect(result.timing.runs).toBe(3);
  });
});

const session = (checks: number, indexRequests: number, bundlePath?: string) =>
  createEditorSessionMemoryMeasurement({
    ...options(bundlePath),
    docsFolder: "docs",
    pageSize: PAGE_SIZE,
    checks,
    indexRequests,
  });

const fresh = (
  build?: typeof buildIndex,
  configYaml = options().configYaml,
) => {
  const { corpusDir } = options();
  return createFreshMeasurement({
    name: "fresh-tiny",
    description: "A tiny run.",
    corpusDir,
    configYaml,
    runs: 3,
    target: { of: "p95", limit: 60_000 },
    ...(build === undefined ? {} : { build }),
  });
};

describe("freshness check", () => {
  it("loads the saved index on every run", SLOW, async () => {
    const result = await runMeasurement(fresh());
    expect(result.timing.runs).toBe(3);
  });

  it("fails when the index is built again", SLOW, async () => {
    const rebuild: typeof buildIndex = (settings) =>
      buildIndex({ ...settings, refresh: "full" });
    await expect(runMeasurement(fresh(rebuild))).rejects.toThrow(
      'the index was "full", not "unchanged"',
    );
  });

  it("deletes the copy when the settings can't be read", SLOW, async () => {
    // The check after each test looks for a copy left behind.
    await expect(
      runMeasurement(fresh(undefined, "include: [\n")),
    ).rejects.toThrow(".tulis/config.yaml");
  });
});

describe("session memory", () => {
  it("checks pages and asks again with the real engine", SLOW, async () => {
    const result = await runMeasurement(session(3, 2));
    expect(result.timing.runs).toBe(1);
  });

  it("sends 60 different pages, then 10 index requests", SLOW, async () => {
    const large = await createTestRepo();
    const log = join(temp, "asked.log");
    try {
      const files: Record<string, string> = {};
      for (let i = 0; i < 60; i++) {
        files[`docs/guide-${String(i)}.md`] = page(i);
      }
      await large.commit({ message: "docs", files });
      const worker = standIns.write(`
        const { id, kind, folder, file, text } = message;
        fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ kind, file, text }) + "\\n");
        const cache = path.join(folder, ".git", "tulis", "cache");
        fs.mkdirSync(cache, { recursive: true });
        fs.writeFileSync(path.join(cache, "history.json"), "{}");
        fs.writeFileSync(path.join(cache, "..", "pending.json"), "{}");
        const outcome =
          kind === "index" ? { kind: "indexed", docs: 60 }
          : kind === "check" ? { kind: "checked", flags: [0] }
          : { kind: "found" };
        port.postMessage({ id, outcome });
      `);
      await runMeasurement(
        createEditorSessionMemoryMeasurement({
          ...options(worker),
          corpusDir: large.dir,
          docsFolder: "docs",
          pageSize: PAGE_SIZE,
          checks: 60,
          indexRequests: 10,
        }),
      );
      const asked = readFileSync(log, "utf8")
        .trim()
        .split("\n")
        .map((line): unknown => JSON.parse(line));
      const times = (count: number, kind: string): string[] =>
        Array<string>(count).fill(kind);
      expect(asked.map((request) => kindOf(request))).toEqual([
        // The first index and the wait for what follows it.
        "index",
        "pairs",
        ...times(60, "check"),
        ...times(10, "index"),
        "pairs",
      ]);
      const checks = asked.filter((request) => kindOf(request) === "check");
      expect(
        new Set(checks.map((request) => textOf(request, "file"))).size,
      ).toBe(60);
      for (const request of checks) {
        expect(textOf(request, "text")).toContain("# Guide");
      }
    } finally {
      rmSync(log, { force: true });
      large.cleanup();
    }
  });
});

describe("guards", () => {
  it("fails checks that give no flag at all", SLOW, async () => {
    await expect(runMeasurement(validate(engine(0)))).rejects.toThrow(
      "no flag on any page",
    );
    await expect(runMeasurement(validate(engine(1)))).resolves.toBeDefined();
    const later = "writeHistory(); writePairs();";
    await expect(
      runMeasurement(session(3, 1, engine(0, "", later))),
    ).rejects.toThrow("no flag on any page");
  });

  it(
    "fails when one page is not checked, whatever the rest",
    SLOW,
    async () => {
      const worker = () => engine(1, "", "writeHistory();", true);
      for (const measurement of [validate(worker()), duringHistory(worker())]) {
        await expect(runMeasurement(measurement)).rejects.toThrow(
          /did not check .*guide-0\.md: time-limit/,
        );
      }
    },
  );

  it.each([
    ["memory", createEditorMemoryMeasurement],
    ["cache", createEditorCacheMeasurement],
  ])(
    "fails the %s run when the later work is missing",
    SLOW,
    async (_, create) => {
      const run = (onPairs: string) =>
        runMeasurement(create(options(engine(1, "", onPairs))));
      await expect(run("writePairs();")).rejects.toThrow("never read");
      await expect(run("writeHistory();")).rejects.toThrow("word pairs never");
      await expect(run("writeHistory(); writePairs();")).resolves.toBeDefined();
    },
  );

  it("deletes the copy when the preparation fails", SLOW, async () => {
    const worker = engine(
      1,
      `port.postMessage({ id, outcome: { kind: "failed", problem: "no-git" } });
      return;`,
    );
    // The check after each test looks for a copy left behind.
    await expect(runMeasurement(validate(worker))).rejects.toThrow("no-git");
  });

  it("fails a refresh that leaves the index as it was", SLOW, async () => {
    await expect(runMeasurement(refresh(engine(1)))).rejects.toThrow(
      "did not change",
    );
  });

  it("fails when the history pass had already finished", SLOW, async () => {
    await expect(
      runMeasurement(duringHistory(engine(1, "writeHistory();"))),
    ).rejects.toThrow("already finished before the first check");
  });

  it("passes when the history pass ends after the checks", SLOW, async () => {
    const worker = engine(1, "", "writeHistory();");
    await expect(runMeasurement(duringHistory(worker))).resolves.toBeDefined();
  });

  it("fails when the past edits are never read", SLOW, async () => {
    await expect(runMeasurement(duringHistory(engine(1)))).rejects.toThrow(
      "never read",
    );
  });

  it("says to build the extension when the bundle is missing", async () => {
    await expect(
      runMeasurement(validate(join(temp, "missing.js"))),
    ).rejects.toThrow("Run pnpm build:extension first.");
    expect(existsSync(join(temp, "missing.js"))).toBe(false);
  });
});
