import { execFile } from "node:child_process";
import { rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createEditorCacheMeasurement,
  createEditorFirstMeasurement,
  createEditorIndexAgainMeasurement,
  createEditorHistoryCheckMeasurement,
  createEditorMemoryMeasurement,
  createEditorRefreshMeasurement,
  createEditorSessionMemoryMeasurement,
  createEditorValidateMeasurement,
} from "./editor-measurements.ts";
import { createFreshMeasurement } from "./fresh-measurement.ts";
import type { Measurement, Target } from "./harness.ts";
import {
  CORPUS_SETTINGS,
  createCorpusCopy,
  type CorpusCopy,
} from "./corpus-copy.ts";

const CLI_MAIN = fileURLToPath(
  new URL("../../packages/cli/dist/main.js", import.meta.url),
);
const CORPORA_DIR = fileURLToPath(
  new URL("../../.cache/corpora/", import.meta.url),
);
const HISTORY_CORPORA_DIR = fileURLToPath(
  new URL("../../.cache/corpora-history/", import.meta.url),
);
const EDITOR_WORKER = fileURLToPath(
  new URL(
    "../../packages/vscode/dist/bundle/engine/editor-worker.js",
    import.meta.url,
  ),
);
const HISTORY_TARGET: Target = { of: "max", limit: 5 * 60 * 1000 };
const MB = 1024 * 1024;
/** Where `tulis index` saves the history pass, below the git folder. */
const HISTORY_STATE_PARTS = [".git", "tulis", "cache", "history.json"] as const;
const CHILD_TIMEOUT_MS = 10 * 60 * 1000;
const CHILD_MAX_BUFFER = 16 * 1024 * 1024;

export interface IndexMeasurementOptions {
  readonly name: string;
  readonly description: string;
  /** The corpus clone to copy. */
  readonly corpusDir: string;
  readonly configYaml: string;
}

/**
 * Loads the command line tool. Only the measurements that run it here do so,
 * in setup: loaded for every measurement, it would count in the peak memory of
 * the editor ones, whose own process never loads the engine.
 */
function loadCli(): Promise<typeof import("@tulis-app/cli")> {
  return import("@tulis-app/cli");
}

/** Runs `tulis index` in-process in `cwd`. Throws, with the stderr text, on a non-zero exit code. */
async function runIndex(cwd: string): Promise<void> {
  const { runCli } = await loadCli();
  const stderr: string[] = [];
  const exitCode = await runCli(["index"], {
    cwd,
    env: process.env,
    stdout: {
      write: () => undefined,
    },
    stderr: {
      write: (text) => {
        stderr.push(text);
      },
    },
  });
  if (exitCode !== 0) {
    throw new Error(
      `tulis index exited with code ${String(exitCode)}: ${stderr.join("").trim()}`,
    );
  }
}

/** Builds the cache with the built CLI in a child process, so its memory does not count here. */
function buildCacheInChild(cwd: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    execFile(
      process.execPath,
      [CLI_MAIN, "index"],
      {
        cwd,
        env: process.env,
        timeout: CHILD_TIMEOUT_MS,
        maxBuffer: CHILD_MAX_BUFFER,
        windowsHide: true,
      },
      (error, _stdout, stderr) => {
        if (error === null) {
          resolve();
          return;
        }
        reject(
          new Error(`Building the cache failed: ${stderr.trim()}`, {
            cause: error,
          }),
        );
      },
    );
  });
}

function requireCopy(copy: CorpusCopy | undefined): CorpusCopy {
  if (copy === undefined) {
    throw new Error("The corpus copy was not set up");
  }
  return copy;
}

/** `tulis index` from an empty cache: the cache is deleted before every run. */
export function createIndexFirstMeasurement(
  options: IndexMeasurementOptions,
): Measurement {
  let copy: CorpusCopy | undefined;
  return {
    name: options.name,
    description: options.description,
    warmups: 0,
    iterations: 3,
    async setup(): Promise<void> {
      await loadCli();
      copy = await createCorpusCopy(options);
    },
    async beforeEach(): Promise<void> {
      await requireCopy(copy).resetCache();
    },
    async run(): Promise<void> {
      await runIndex(requireCopy(copy).dir);
    },
    async teardown(): Promise<void> {
      await copy?.remove();
    },
  };
}

/** `tulis index` with a full cache, built once in a child process. */
export function createIndexAgainMeasurement(
  options: IndexMeasurementOptions,
): Measurement {
  let copy: CorpusCopy | undefined;
  return {
    name: options.name,
    description: options.description,
    warmups: 1,
    iterations: 5,
    async setup(): Promise<void> {
      await loadCli();
      const created = await createCorpusCopy(options);
      try {
        await buildCacheInChild(created.dir);
      } catch (error) {
        await created.remove();
        throw error;
      }
      copy = created;
    },
    async run(): Promise<void> {
      await runIndex(requireCopy(copy).dir);
    },
    async teardown(): Promise<void> {
      await copy?.remove();
    },
  };
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

export interface HistoryMeasurementOptions extends IndexMeasurementOptions {
  /** Runs `tulis index` in a folder. Default: in-process. Tests replace it. */
  readonly indexStep?: (cwd: string) => Promise<void>;
  readonly target?: Target;
}

/**
 * `tulis index` with a full cache, reading the history from scratch: only the
 * saved history state is deleted before each run. The copy is not shallow, so
 * Tulis reads the history of the corpus clone.
 */
export function createIndexHistoryMeasurement(
  options: HistoryMeasurementOptions,
): Measurement {
  const indexStep = options.indexStep ?? runIndex;
  let copy: CorpusCopy | undefined;
  return {
    name: options.name,
    description: options.description,
    ...(options.target === undefined ? {} : { target: options.target }),
    warmups: 0,
    iterations: 3,
    async setup(): Promise<void> {
      if (!(await pathExists(join(options.corpusDir, ".git")))) {
        throw new Error(
          `History corpus not found at ${options.corpusDir}. Run pnpm corpora:history first.`,
        );
      }
      await loadCli();
      const created = await createCorpusCopy({
        corpusDir: options.corpusDir,
        configYaml: options.configYaml,
        withHistory: true,
      });
      try {
        await buildCacheInChild(created.dir);
      } catch (error) {
        await created.remove();
        throw error;
      }
      copy = created;
    },
    async beforeEach(): Promise<void> {
      await rm(join(requireCopy(copy).dir, ...HISTORY_STATE_PARTS), {
        force: true,
      });
    },
    async run(): Promise<void> {
      const { dir } = requireCopy(copy);
      await indexStep(dir);
      if (!(await pathExists(join(dir, ...HISTORY_STATE_PARTS)))) {
        throw new Error(
          "tulis index did not finish the history pass: history.json was not written",
        );
      }
    },
    async teardown(): Promise<void> {
      await copy?.remove();
    },
  };
}

const kubernetes = {
  corpusDir: join(CORPORA_DIR, CORPUS_SETTINGS.kubernetes.folder),
  configYaml: CORPUS_SETTINGS.kubernetes.configYaml,
};
const gitlab = {
  corpusDir: join(CORPORA_DIR, CORPUS_SETTINGS.gitlab.folder),
  configYaml: CORPUS_SETTINGS.gitlab.configYaml,
};

const historyKubernetes = {
  corpusDir: join(HISTORY_CORPORA_DIR, CORPUS_SETTINGS.kubernetes.folder),
  configYaml: CORPUS_SETTINGS.kubernetes.configYaml,
};
const historyGovuk = {
  corpusDir: join(HISTORY_CORPORA_DIR, CORPUS_SETTINGS.govuk.folder),
  configYaml: CORPUS_SETTINGS.govuk.configYaml,
};

const editorKubernetes = { ...kubernetes, bundlePath: EDITOR_WORKER };
/** With past edits to read, as in a writer's own clone. */
const editorHistoryKubernetes = {
  ...historyKubernetes,
  bundlePath: EDITOR_WORKER,
};
/** The folder of the Kubernetes pages that the config includes. */
const KUBERNETES_DOCS = "content/en/docs";
const validatePages = {
  docsFolder: KUBERNETES_DOCS,
  pageSize: { minLines: 250, maxLines: 350 },
};

const EDITOR_MEASUREMENTS: readonly Measurement[] = [
  createEditorFirstMeasurement({
    corpusDir: join(CORPORA_DIR, CORPUS_SETTINGS.govuk.folder),
    configYaml: CORPUS_SETTINGS.govuk.configYaml,
    bundlePath: EDITOR_WORKER,
    name: "editor-first-govuk",
    description:
      "First index of the GOV.UK developer docs in the editor worker, empty cache.",
    runs: 3,
    target: { of: "max", limit: 10_000 },
  }),
  createEditorFirstMeasurement({
    ...editorKubernetes,
    name: "editor-first-kubernetes",
    description:
      "First index of the Kubernetes docs in the editor worker, empty cache.",
    runs: 3,
    target: { of: "max", limit: 60_000 },
  }),
  createEditorMemoryMeasurement({
    ...editorHistoryKubernetes,
    name: "editor-memory-kubernetes",
    description:
      "Peak memory of one first index of the Kubernetes docs in the editor worker, with reading past edits and looking for word pairs.",
    target: { of: "peak-memory", limit: 500 * MB },
  }),
  createEditorCacheMeasurement({
    ...editorHistoryKubernetes,
    name: "editor-cache-kubernetes",
    description:
      "Size on disk of the saved data after a first index of the Kubernetes docs, with reading past edits and looking for word pairs.",
    target: { of: "size", limit: 100 * MB },
  }),
  createFreshMeasurement({
    ...kubernetes,
    name: "fresh-kubernetes",
    description:
      "Freshness check of the Kubernetes docs with no change: main is compared with the saved index, which is loaded.",
    runs: 20,
    target: { of: "p95", limit: 100 },
  }),
  createEditorIndexAgainMeasurement({
    ...editorKubernetes,
    name: "editor-index-again-kubernetes",
    description:
      "Index request with no change in the editor worker: the freshness check, the team files and word list, the whole report, and a second index load for word pairs.",
    runs: 20,
  }),
  createEditorSessionMemoryMeasurement({
    ...editorHistoryKubernetes,
    ...validatePages,
    name: "editor-session-memory-kubernetes",
    description:
      "Peak memory of one editor worker: a first index of the Kubernetes docs, 60 page checks, then 10 index requests.",
    checks: 60,
    indexRequests: 10,
    target: { of: "peak-memory", limit: 500 * MB },
  }),
  createEditorValidateMeasurement({
    ...editorKubernetes,
    ...validatePages,
    name: "editor-validate-kubernetes",
    description:
      "Validate the changed lines of a Kubernetes page of 300 lines.",
    runs: 60,
    whole: false,
    target: { of: "p95", limit: 500 },
  }),
  createEditorValidateMeasurement({
    ...editorKubernetes,
    ...validatePages,
    name: "editor-validate-file-kubernetes",
    description: "Validate a whole Kubernetes page of 300 lines.",
    runs: 60,
    whole: true,
    target: { of: "p95", limit: 1000 },
  }),
  createEditorRefreshMeasurement({
    ...editorKubernetes,
    name: "editor-refresh-kubernetes",
    description: "Index refresh after a pull that changes 20 Kubernetes docs.",
    docsFolder: KUBERNETES_DOCS,
    runs: 5,
    docsPerPull: 20,
    target: { of: "max", limit: 3000 },
  }),
  createEditorHistoryCheckMeasurement({
    ...editorHistoryKubernetes,
    ...validatePages,
    name: "editor-validate-after-first-index-kubernetes",
    description:
      "Validate Kubernetes pages right after a first index; past edits are still being read when the first check starts.",
    runs: 20,
    target: { of: "p95", limit: 500 },
  }),
];

export const MEASUREMENTS: readonly Measurement[] = [
  createIndexFirstMeasurement({
    ...kubernetes,
    name: "index-first-kubernetes",
    description:
      "tulis index on the Kubernetes docs with an empty cache, one worker.",
  }),
  createIndexFirstMeasurement({
    ...gitlab,
    name: "index-first-gitlab",
    description:
      "tulis index on the GitLab docs with an empty cache, one worker.",
  }),
  createIndexAgainMeasurement({
    ...kubernetes,
    name: "index-again-kubernetes",
    description:
      "tulis index on the Kubernetes docs with a full cache, one worker.",
  }),
  createIndexAgainMeasurement({
    ...gitlab,
    name: "index-again-gitlab",
    description:
      "tulis index on the GitLab docs with a full cache, one worker.",
  }),
  createIndexHistoryMeasurement({
    ...historyKubernetes,
    target: HISTORY_TARGET,
    name: "history-kubernetes",
    description:
      "tulis index with a full cache, reading up to 5,000 commits of Kubernetes docs history from scratch, one worker.",
  }),
  createIndexHistoryMeasurement({
    ...historyGovuk,
    target: HISTORY_TARGET,
    name: "history-govuk",
    description:
      "tulis index with a full cache, reading up to 5,000 commits of GOV.UK developer docs history from scratch, one worker.",
  }),
  ...EDITOR_MEASUREMENTS,
];

/** The measurement with this name, or undefined. */
export function findMeasurement(name: string): Measurement | undefined {
  return MEASUREMENTS.find((measurement) => measurement.name === name);
}

/**
 * The measurements to run: all of them when `names` is empty, otherwise the
 * named ones in the order given (a repeated name runs once). Throws on an
 * unknown name.
 */
export function selectMeasurements(names: readonly string[]): Measurement[] {
  if (names.length === 0) {
    return [...MEASUREMENTS];
  }
  const selected: Measurement[] = [];
  for (const name of names) {
    const measurement = findMeasurement(name);
    if (measurement === undefined) {
      throw new Error(
        `Unknown measurement "${name.slice(0, 64)}". Known names: ${MEASUREMENTS.map((m) => m.name).join(", ")}`,
      );
    }
    if (!selected.includes(measurement)) {
      selected.push(measurement);
    }
  }
  return selected;
}
