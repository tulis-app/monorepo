// Measurements that go through the packed editor worker, as the editor does.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createBenchGit } from "./bench-git.ts";
import { createCorpusCopy, type CorpusCopy } from "./corpus-copy.ts";
import { findPages, pickPages, writePage, type PageSize } from "./doc-pages.ts";
import type { Measurement, Target } from "./harness.ts";
import { preparePulls, type Pull } from "./pull-commits.ts";
import {
  historyFile,
  requireRefreshed,
  sizeOnDisk,
  wordPairsFile,
} from "./saved-data.ts";
import {
  requireBundle,
  startEditorWorker,
  type EditorWorker,
} from "./worker-client.ts";

export interface EditorOptions {
  readonly name: string;
  readonly description: string;
  readonly corpusDir: string;
  readonly configYaml: string;
  /** The packed editor worker. */
  readonly bundlePath: string;
  readonly target?: Target;
}

/** A throwaway copy with the worker that works on it. */
interface Session {
  readonly dir: string;
  readonly worker: () => EditorWorker;
  /** Stops the worker, if any, and starts a new one. */
  restart(): Promise<void>;
  resetCache(): Promise<void>;
  /** Stops the worker and deletes the copy. */
  close(): Promise<void>;
}

function required<T>(value: T | undefined): T {
  if (value === undefined) {
    throw new Error("The measurement was not set up");
  }
  return value;
}

async function openSession(
  options: EditorOptions,
  withHistory = false,
): Promise<Session> {
  requireBundle(options.bundlePath);
  if (withHistory && !existsSync(join(options.corpusDir, ".git"))) {
    throw new Error(
      `History corpus not found at ${options.corpusDir}. Run pnpm corpora:history first.`,
    );
  }
  const copy: CorpusCopy = await createCorpusCopy({
    corpusDir: options.corpusDir,
    configYaml: options.configYaml,
    runGit: createBenchGit(),
    withHistory,
  });
  let worker: EditorWorker | undefined;
  async function stop(): Promise<void> {
    await worker?.stop();
    worker = undefined;
  }
  return {
    dir: copy.dir,
    worker: () => required(worker),
    async restart() {
      await stop();
      worker = startEditorWorker(options.bundlePath);
    },
    resetCache: () => copy.resetCache(),
    async close() {
      try {
        await stop();
      } finally {
        await copy.remove();
      }
    },
  };
}

/** Opens a session and prepares it; nothing is left behind when that fails. */
async function prepareSession(
  options: EditorOptions,
  prepare: (session: Session) => Promise<void>,
  withHistory = false,
): Promise<Session> {
  const session = await openSession(options, withHistory);
  try {
    await prepare(session);
  } catch (error) {
    await session.close();
    throw error;
  }
  return session;
}

async function learn(session: Session): Promise<void> {
  if ((await session.worker().index(session.dir)) === 0) {
    throw new Error("The editor worker read no docs");
  }
}

/** A new worker that has learned the folder and finished what follows. */
async function startLearned(session: Session): Promise<void> {
  await session.restart();
  await learn(session);
  await session.worker().followUp(session.dir);
}

function requireHistoryRead(dir: string): void {
  if (!existsSync(historyFile(dir))) {
    throw new Error("The past edits were never read in this run");
  }
}

/**
 * One first index with everything the worker goes on to do after it: reading
 * past edits and looking for word pairs. Throws when either did not happen.
 */
async function learnInFull(session: Session): Promise<void> {
  await startLearned(session);
  requireHistoryRead(session.dir);
  if (!existsSync(wordPairsFile(session.dir))) {
    throw new Error("The look for word pairs never ended in this run");
  }
}

function requireSomeFlag(flags: number): void {
  if (flags === 0) {
    throw new Error(
      "The checks gave no flag on any page, so they did not do their work",
    );
  }
}

function describe(options: EditorOptions) {
  const { name, description, target } = options;
  return { name, description, ...(target === undefined ? {} : { target }) };
}

/** The first index from an empty cache, each run in a new worker. */
export function createEditorFirstMeasurement(
  options: EditorOptions & { readonly runs: number },
): Measurement {
  let session: Session | undefined;
  return {
    ...describe(options),
    warmups: 0,
    iterations: options.runs,
    async setup() {
      session = await openSession(options);
    },
    async beforeEach() {
      const current = required(session);
      await current.restart();
      await current.resetCache();
    },
    async run() {
      await learn(required(session));
    },
    async teardown() {
      await session?.close();
    },
  };
}

/** What a memory measurement goes on to do with the same worker. */
interface LaterWork {
  /** Untimed, but its memory counts too. */
  prepare(session: Session): Promise<void>;
  run(session: Session): Promise<void>;
}

/**
 * One first index and what follows it, then any later work, for the peak
 * memory of the process.
 */
export function createEditorMemoryMeasurement(
  options: EditorOptions,
  later?: LaterWork,
): Measurement {
  let session: Session | undefined;
  return {
    ...describe(options),
    warmups: 0,
    iterations: 1,
    async setup() {
      session = await prepareSession(
        options,
        async (current) => {
          await later?.prepare(current);
        },
        true,
      );
    },
    async run() {
      const current = required(session);
      await learnInFull(current);
      await later?.run(current);
    },
    async teardown() {
      await session?.close();
    },
  };
}

export interface SessionMemoryOptions extends EditorOptions {
  readonly docsFolder: string;
  readonly pageSize: PageSize;
  /** Checks, each of a different page. */
  readonly checks: number;
  /** Index requests after the checks. */
  readonly indexRequests: number;
}

/** A first index, then checks and more index requests, in one worker. */
export function createEditorSessionMemoryMeasurement(
  options: SessionMemoryOptions,
): Measurement {
  const files: string[] = [];
  return createEditorMemoryMeasurement(options, {
    async prepare(session) {
      const pages = findPages(
        createBenchGit(),
        session.dir,
        options.docsFolder,
        options.checks,
        options.pageSize,
      );
      // Only the paths are kept: each text is read back when it is sent.
      for await (const page of pages) {
        files.push(await writePage(session.dir, page));
      }
    },
    async run(session) {
      let flags = 0;
      for (const file of files) {
        const text = await readFile(file, "utf8");
        flags += await session.worker().check(session.dir, file, text, false);
      }
      requireSomeFlag(flags);
      for (let i = 0; i < options.indexRequests; i++) {
        await learn(session);
      }
      // The last request goes on working after its reply.
      await session.worker().followUp(session.dir);
    },
  });
}

/** The space the saved data takes after a first index and what follows it. */
export function createEditorCacheMeasurement(
  options: EditorOptions,
): Measurement {
  let session: Session | undefined;
  return {
    ...describe(options),
    warmups: 0,
    iterations: 1,
    async setup() {
      session = await openSession(options, true);
    },
    async run() {
      await learnInFull(required(session));
    },
    readSizeBytes: () =>
      sizeOnDisk(join(required(session).dir, ".git", "tulis")),
    async teardown() {
      await session?.close();
    },
  };
}

/** An index request when nothing changed since the last one. */
export function createEditorIndexAgainMeasurement(
  options: EditorOptions & { readonly runs: number },
): Measurement {
  let session: Session | undefined;
  return {
    ...describe(options),
    warmups: 1,
    iterations: options.runs,
    async setup() {
      session = await prepareSession(options, startLearned);
    },
    async beforeEach() {
      // The index request before this one goes on working after its reply.
      const current = required(session);
      await current.worker().followUp(current.dir);
    },
    async run() {
      await learn(required(session));
    },
    async teardown() {
      await session?.close();
    },
  };
}

export interface RefreshOptions extends EditorOptions {
  readonly docsFolder: string;
  readonly runs: number;
  readonly docsPerPull: number;
}

/** An index request after `main` moved to a commit that changes some docs. */
export function createEditorRefreshMeasurement(
  options: RefreshOptions,
): Measurement {
  const git = createBenchGit();
  let session: Session | undefined;
  let pulls: Pull[] = [];
  /** The pull whose index request has not been looked at yet. */
  let asked: Pull | undefined;
  let next = 0;

  async function checkAsked(): Promise<void> {
    if (asked === undefined) {
      return;
    }
    const { dir, worker } = required(session);
    await worker().followUp(dir);
    await requireRefreshed(dir, asked);
    asked = undefined;
  }

  return {
    ...describe(options),
    warmups: 0,
    iterations: options.runs,
    async setup() {
      session = await prepareSession(options, async (current) => {
        await startLearned(current);
        pulls = await preparePulls({
          git,
          dir: current.dir,
          folder: options.docsFolder,
          pulls: options.runs,
          docsPerPull: options.docsPerPull,
        });
      });
    },
    async beforeEach() {
      await checkAsked();
      asked = required(pulls[next]);
      next += 1;
      await git(
        ["update-ref", "refs/heads/main", asked.commit],
        required(session).dir,
        60_000,
      );
    },
    async run() {
      await learn(required(session));
    },
    async teardown() {
      try {
        await checkAsked();
      } finally {
        await session?.close();
      }
    },
  };
}

export interface ValidateOptions extends EditorOptions {
  readonly docsFolder: string;
  readonly pageSize: PageSize;
  /** Timed checks, each of a different page. */
  readonly runs: number;
}

interface PageChecks {
  /** Picks the pages of the session's copy and writes them there, edited. */
  prepare(session: Session, count: number): Promise<void>;
  checkNext(session: Session, whole: boolean): Promise<void>;
  /** Throws when every page was checked and not one got a flag. */
  requireFlags(): void;
}

function createPageChecks(options: ValidateOptions): PageChecks {
  let pages: { file: string; text: string }[] = [];
  let next = 0;
  let flags = 0;
  return {
    async prepare(session, count) {
      const picked = await pickPages(
        createBenchGit(),
        session.dir,
        options.docsFolder,
        count,
        options.pageSize,
      );
      pages = [];
      for (const page of picked) {
        const file = await writePage(session.dir, page);
        pages.push({ file, text: page.text });
      }
    },
    async checkNext(session, whole) {
      const { file, text } = required(pages[next]);
      next += 1;
      flags += await session.worker().check(session.dir, file, text, whole);
    },
    requireFlags() {
      if (next > 0) {
        requireSomeFlag(flags);
      }
    },
  };
}

/** Checks of edited pages against a saved index. */
export function createEditorValidateMeasurement(
  options: ValidateOptions & { readonly whole: boolean },
): Measurement {
  const checks = createPageChecks(options);
  let session: Session | undefined;
  return {
    ...describe(options),
    warmups: 1,
    iterations: options.runs,
    async setup() {
      session = await prepareSession(options, async (current) => {
        // One more page, for the warmup.
        await checks.prepare(current, options.runs + 1);
        await startLearned(current);
      });
    },
    async run() {
      await checks.checkNext(required(session), options.whole);
    },
    async teardown() {
      await session?.close();
      checks.requireFlags();
    },
  };
}

/**
 * Checks made one after another right after the first index. Past edits are
 * still being read when the first check starts; that read can end before the
 * last one does.
 */
export function createEditorHistoryCheckMeasurement(
  options: ValidateOptions,
): Measurement {
  const checks = createPageChecks(options);
  let session: Session | undefined;
  let started = false;
  let done = 0;
  return {
    ...describe(options),
    warmups: 0,
    iterations: options.runs,
    async setup() {
      session = await prepareSession(
        options,
        async (current) => {
          await checks.prepare(current, options.runs);
          await current.restart();
          await learn(current);
        },
        true,
      );
    },
    beforeEach() {
      if (!started && existsSync(historyFile(required(session).dir))) {
        throw new Error(
          "The history pass had already finished before the first check",
        );
      }
      started = true;
    },
    async run() {
      await checks.checkNext(required(session), false);
      done += 1;
    },
    async teardown() {
      try {
        // Only after a full set of checks: a failed run has its own error.
        if (done === options.runs) {
          const current = required(session);
          await current.worker().followUp(current.dir);
          requireHistoryRead(current.dir);
          checks.requireFlags();
        }
      } finally {
        await session?.close();
      }
    },
  };
}
