import { afterEach, describe, expect, it } from "vitest";
import { createStandIns } from "./stand-in-worker.ts";
import {
  startEditorWorker,
  WORKER_LIMITS,
  type EditorWorker,
} from "./worker-client.ts";

const standIns = createStandIns();
const workers: EditorWorker[] = [];

/** A client of a stand-in worker that handles each message with `body`. */
function start(body: string): EditorWorker {
  const worker = startEditorWorker(standIns.write(body));
  workers.push(worker);
  return worker;
}

afterEach(async () => {
  for (const worker of workers.splice(0)) {
    await worker.stop();
  }
  standIns.removeAll();
});

describe("startEditorWorker", () => {
  it("says to build the extension when the bundle is missing", () => {
    expect(() => startEditorWorker("/no/such/editor-worker.js")).toThrow(
      "Run pnpm build:extension first.",
    );
  });

  it("starts the worker with its memory limits", async () => {
    const worker = start(`
      const threads = process.getBuiltinModule("node:worker_threads");
      const docs = threads.resourceLimits.maxYoungGenerationSizeMb;
      port.postMessage({ id: message.id, outcome: { kind: "indexed", docs } });
    `);
    expect(await worker.index("/f")).toBe(
      WORKER_LIMITS.maxYoungGenerationSizeMb,
    );
  });

  it("gets answers, past any progress messages", async () => {
    const worker = start(`
      const { id, kind } = message;
      if (kind === "index") {
        port.postMessage({ kind: "index-progress", id, done: 1, total: 2 });
        port.postMessage({ id, outcome: { kind: "indexed", docs: 2 } });
      } else if (kind === "check") {
        const flags = message.whole ? [1, 2] : [1];
        port.postMessage({ id, outcome: { kind: "checked", flags } });
      } else {
        port.postMessage({ id, outcome: { kind: "found" } });
      }
    `);
    expect(await worker.index("/f")).toBe(2);
    expect(await worker.check("/f", "/f/a.md", "A", true)).toBe(2);
    await expect(worker.followUp("/f")).resolves.toBeUndefined();
  });

  it("rejects a page that was not checked, with the reason", async () => {
    const worker = start(`
      const outcome = { kind: "not-checked", reason: { kind: "too-large" } };
      port.postMessage({ id: message.id, outcome });
    `);
    await expect(worker.check("/f", "/f/a.md", "A", false)).rejects.toThrow(
      "The editor worker did not check /f/a.md: too-large",
    );
  });

  it("rejects a failed outcome with its problem", async () => {
    const worker = start(`
      const outcome = { kind: "failed", problem: "no-git", errorName: "Oops" };
      port.postMessage({ id: message.id, outcome });
    `);
    await expect(worker.index("/f")).rejects.toThrow(
      "The editor worker failed: no-git (Oops)",
    );
  });

  it("rejects when the worker crashes, then and later", async () => {
    const worker = start(`throw new Error("boom");`);
    await expect(worker.index("/f")).rejects.toThrow(
      "The editor worker crashed: boom",
    );
    await expect(worker.index("/f")).rejects.toThrow("boom");
  });

  it("rejects when the worker exits without an answer", async () => {
    const worker = start(`process.exit(0);`);
    await expect(worker.index("/f")).rejects.toThrow(
      "stopped before it answered",
    );
  });
});
