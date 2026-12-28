// Talks to the packed editor worker the way the editor does.
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";

/**
 * The editor starts its worker with these, so the speed test does too. This is
 * a copy of packages/vscode/src/worker/worker-limits.ts, which scripts can't
 * import. The test "start the worker with the same memory limits as the speed
 * test" in scripts/extension/bundle.test.ts fails when the two differ.
 */
export const WORKER_LIMITS = Object.freeze({ maxYoungGenerationSizeMb: 12 });

/** Every request rejects when the worker crashes, stops or says it failed. */
export interface EditorWorker {
  /** Learns the folder. Resolves with the number of docs read. */
  index(folder: string): Promise<number>;
  /**
   * Checks the changed lines of a page, or the whole page. Resolves with the
   * number of flags, and rejects when the page was not checked.
   */
  check(
    folder: string,
    file: string,
    text: string,
    whole: boolean,
  ): Promise<number>;
  /** Waits for what the worker goes on to do by itself after an index. */
  followUp(folder: string): Promise<void>;
  stop(): Promise<void>;
}

type Outcome = Readonly<Record<string, unknown>>;

interface Waiting {
  resolve(outcome: Outcome): void;
  reject(error: Error): void;
}

function isRecord(value: unknown): value is Outcome {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function requireBundle(bundlePath: string): void {
  if (!existsSync(bundlePath)) {
    throw new Error(
      `The packed editor worker is not at ${bundlePath}. Run pnpm build:extension first.`,
    );
  }
}

function failureText(outcome: Outcome): string {
  const { problem, errorName } = outcome;
  const what = typeof problem === "string" ? problem : "unknown problem";
  return typeof errorName === "string" ? `${what} (${errorName})` : what;
}

/** Hands a reply to whoever asked. Progress messages are not answers. */
function deliver(waiting: Map<number, Waiting>, reply: unknown): void {
  if (!isRecord(reply) || reply["kind"] === "index-progress") {
    return;
  }
  const { id, outcome } = reply;
  if (typeof id !== "number") {
    return;
  }
  const asked = waiting.get(id);
  if (asked === undefined) {
    return;
  }
  waiting.delete(id);
  if (!isRecord(outcome)) {
    asked.reject(new Error("The editor worker sent a reply with no outcome."));
  } else if (outcome["kind"] === "failed") {
    asked.reject(
      new Error(`The editor worker failed: ${failureText(outcome)}`),
    );
  } else {
    asked.resolve(outcome);
  }
}

function unexpected(outcome: Outcome): Error {
  return new Error(
    `The editor worker gave an unexpected answer: ${String(outcome["kind"]).slice(0, 40)}`,
  );
}

function readDocs(outcome: Outcome): number {
  const { kind, docs } = outcome;
  if (kind !== "indexed" || typeof docs !== "number") {
    throw unexpected(outcome);
  }
  return docs;
}

function readFlags(outcome: Outcome, file: string): number {
  const { kind, reason, flags } = outcome;
  if (kind === "not-checked") {
    const why = isRecord(reason) ? String(reason["kind"]) : "no reason given";
    throw new Error(
      `The editor worker did not check ${file}: ${why.slice(0, 40)}`,
    );
  }
  if (kind !== "checked" || !Array.isArray(flags)) {
    throw unexpected(outcome);
  }
  return flags.length;
}

export function startEditorWorker(bundlePath: string): EditorWorker {
  requireBundle(bundlePath);
  const worker = new Worker(pathToFileURL(bundlePath), {
    workerData: { gitPath: undefined },
    resourceLimits: WORKER_LIMITS,
  });
  const waiting = new Map<number, Waiting>();
  let lastId = 0;
  let dead: Error | undefined;

  function die(error: Error): void {
    dead ??= error;
    for (const asked of waiting.values()) {
      asked.reject(dead);
    }
    waiting.clear();
  }

  worker.on("message", (reply: unknown) => {
    deliver(waiting, reply);
  });
  worker.on("error", (error: unknown) => {
    const detail = error instanceof Error ? error.message : "unknown error";
    die(new Error(`The editor worker crashed: ${detail}`, { cause: error }));
  });
  worker.on("exit", () => {
    die(new Error("The editor worker stopped before it answered."));
  });

  function ask(request: Outcome): Promise<Outcome> {
    return new Promise<Outcome>((resolve, reject) => {
      if (dead !== undefined) {
        reject(dead);
        return;
      }
      lastId += 1;
      waiting.set(lastId, { resolve, reject });
      worker.postMessage({ ...request, id: lastId });
    });
  }

  return {
    async index(folder) {
      return readDocs(await ask({ kind: "index", folder }));
    },
    async check(folder, file, text, whole) {
      const request = {
        kind: "check",
        folder,
        file,
        text,
        count: false,
        whole,
      };
      return readFlags(await ask(request), file);
    },
    async followUp(folder) {
      // Asking for word pairs is answered only once that work has ended.
      const outcome = await ask({ kind: "pairs", folder, page: undefined });
      if (outcome["kind"] !== "found") {
        throw unexpected(outcome);
      }
    },
    async stop() {
      await worker.terminate();
    },
  };
}
