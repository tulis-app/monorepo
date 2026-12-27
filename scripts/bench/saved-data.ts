// Reads what Tulis saved in a throwaway copy.
import { lstat, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { Pull } from "./pull-commits.ts";

const MAX_INDEX_BYTES = 64 * 1024 * 1024;
/** `lstat` counts the space a file takes in blocks of this size. */
const BLOCK_BYTES = 512;

export function historyFile(dir: string): string {
  return join(dir, ".git", "tulis", "cache", "history.json");
}

/** Where the word pairs to ask about are saved, also when there are none. */
export function wordPairsFile(dir: string): string {
  return join(dir, ".git", "tulis", "pending.json");
}

/** The space everything under `path` takes on disk. Links are not followed. */
export async function sizeOnDisk(path: string): Promise<number> {
  const info = await lstat(path);
  // Windows reports no blocks, so the file's length stands in.
  let total =
    process.platform === "win32" ? info.size : info.blocks * BLOCK_BYTES;
  if (info.isDirectory()) {
    for (const name of await readdir(path)) {
      total += await sizeOnDisk(join(path, name));
    }
  }
  return total;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readSavedData(dir: string, commit: string): Promise<unknown> {
  const file = join(dir, ".git", "tulis", "cache", "indexes", `${commit}.json`);
  try {
    if ((await lstat(file)).size > MAX_INDEX_BYTES) {
      return undefined;
    }
    const saved: unknown = JSON.parse(await readFile(file, "utf8"));
    return isRecord(saved) ? saved["data"] : undefined;
  } catch {
    return undefined;
  }
}

/** The blob ID of each doc in a saved index. */
function savedBlobs(docs: readonly unknown[]): Map<unknown, unknown> {
  return new Map(
    docs.flatMap((doc) =>
      isRecord(doc) ? [[doc["path"], doc["blobId"]]] : [],
    ),
  );
}

/**
 * Throws unless the saved index of the pull's commit holds the new contents,
 * and only the changed docs were read again (so it was not built from nothing).
 */
export async function requireRefreshed(dir: string, pull: Pull): Promise<void> {
  const data = await readSavedData(dir, pull.commit);
  if (isRecord(data)) {
    const { docs, stats } = data;
    if (Array.isArray(docs) && isRecord(stats)) {
      const blobs = savedBlobs(docs);
      const holds = pull.changed.every(
        (doc) => blobs.get(doc.path) === doc.blobId,
      );
      if (holds && stats["analysed"] === pull.changed.length) {
        return;
      }
    }
  }
  throw new Error(
    "The index did not change as expected: it does not show a refresh of the changed docs",
  );
}
