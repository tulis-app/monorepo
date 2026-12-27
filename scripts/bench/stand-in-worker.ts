// For tests: a small worker that answers as the test says, in place of the
// packed editor worker.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface StandIns {
  /**
   * Writes a worker and returns its path. `body` runs for each `message`, and
   * can answer with `port.postMessage`; `fs` and `path` are there to use.
   */
  write(body: string): string;
  removeAll(): void;
}

export function createStandIns(): StandIns {
  const folders: string[] = [];
  return {
    write(body) {
      const folder = mkdtempSync(join(tmpdir(), "tulis-stand-in-"));
      folders.push(folder);
      const file = join(folder, "worker.mjs");
      writeFileSync(
        file,
        [
          'import fs from "node:fs";',
          'import path from "node:path";',
          'import { parentPort as port } from "node:worker_threads";',
          'port.on("message", (message) => {',
          body,
          "});",
          "",
        ].join("\n"),
      );
      return file;
    },
    removeAll() {
      for (const folder of folders.splice(0)) {
        rmSync(folder, { recursive: true, force: true });
      }
    },
  };
}
