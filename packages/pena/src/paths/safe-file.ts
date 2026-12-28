import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import {
  lstat,
  mkdir,
  open,
  readdir,
  rename,
  rm,
  rmdir,
  unlink,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { isLocked, retryWhileLocked } from "./retry-locked.js";
import {
  checkRelativePath,
  isMissingError,
  SafePathError,
  type RelativePath,
} from "./safe-path.js";

const MAX_CHUNK_BYTES = 64 * 1024;
// The name of writeFileAtomic's temp file, and the test for such a name. A
// fixed short prefix, so a long target name can't push the temp name past the
// file system's limit.
const TEMP_NAME = /^\.tulis-write-[0-9a-f]{16}\.tmp$/;

function tempName(): string {
  return `.tulis-write-${randomBytes(8).toString("hex")}.tmp`;
}

/** True when `name` is the whole name of a temp file writeFileAtomic makes. */
export function isTempFileName(name: string): boolean {
  return TEMP_NAME.test(name);
}

/** O_NONBLOCK does not exist on Windows. */
const optionalConstants: Partial<typeof constants> = constants;

/**
 * For a second try after a wait: refuses a link anywhere on the way to a path
 * that had none when it was resolved. With `below`, only names under that
 * folder are looked at.
 */
export async function refuseNewLink(
  realPath: string,
  problem: "link-refused" | "not-a-real-folder",
  below?: string,
): Promise<void> {
  for (let path = realPath; path !== below; path = dirname(path)) {
    if ((await lstat(path)).isSymbolicLink()) {
      throw new SafePathError(problem);
    }
    if (dirname(path) === path) {
      return;
    }
  }
}

/**
 * Opens with O_NONBLOCK where it exists (a FIFO must not hang), must be a
 * regular file, at most maxBytes. Reads at most maxBytes + 1 bytes.
 */
export async function readRegularFileCapped(
  realFile: string,
  maxBytes: number,
): Promise<Buffer> {
  const handle = await retryWhileLocked(async (afterWait) => {
    if (afterWait) {
      await refuseNewLink(realFile, "link-refused");
    }
    return open(
      realFile,
      constants.O_RDONLY | (optionalConstants.O_NONBLOCK ?? 0),
    );
  });
  try {
    const info = await handle.stat();
    if (!info.isFile()) {
      throw new SafePathError("not-a-file");
    }
    if (info.size > maxBytes) {
      throw new SafePathError("too-large");
    }
    // The buffer follows the file's size, not the cap: a small file must not
    // allocate the whole cap. The loop still stops at maxBytes + 1 bytes, so a
    // file that grows after the stat can't make us read more.
    const cap = maxBytes + 1;
    const chunkSize = Math.min(info.size + 1, MAX_CHUNK_BYTES);
    const chunks: Buffer[] = [];
    let total = 0;
    while (total < cap) {
      const chunk = Buffer.alloc(Math.min(chunkSize, cap - total));
      const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
      if (bytesRead === 0) {
        break;
      }
      chunks.push(chunk.subarray(0, bytesRead));
      total += bytesRead;
    }
    if (total > maxBytes) {
      throw new SafePathError("too-large");
    }
    return Buffer.concat(chunks, total);
  } finally {
    await handle.close();
  }
}

export type WriteTarget =
  | { readonly kind: "missing" }
  | { readonly kind: "file"; readonly mode: number };

export interface WritePlan {
  /** Deepest existing real folder on the way (the root at least). */
  readonly existingFolder: string;
  /** Folder names still to create below existingFolder, in order. */
  readonly missingFolders: readonly string[];
  readonly fileName: string;
  readonly target: WriteTarget;
}

/**
 * Something that is neither a folder nor a link, as a folder can look for a
 * moment while Windows deletes it. It is worth another look.
 */
class OddEntryError extends SafePathError {
  constructor() {
    super("not-a-real-folder");
  }
}

function isPassing(error: unknown): boolean {
  return error instanceof OddEntryError || isLocked(error);
}

/**
 * true for a real folder, null when nothing is there. A link is refused for
 * good; anything else throws OddEntryError.
 */
async function lookAtFolder(folder: string): Promise<true | null> {
  let info;
  try {
    info = await lstat(folder);
  } catch (error) {
    if (isMissingError(error)) {
      return null;
    }
    throw error;
  }
  if (info.isSymbolicLink()) {
    throw new SafePathError("not-a-real-folder");
  }
  if (!info.isDirectory()) {
    throw new OddEntryError();
  }
  return true;
}

/**
 * Checks the path, lstats every existing folder (no links), and the target if
 * all folders exist (regular file, not a link).
 */
export async function planWrite(
  realRoot: string,
  path: RelativePath,
): Promise<WritePlan> {
  checkRelativePath(path);
  const folderNames = path.slice(0, -1);
  const fileName = path[path.length - 1];
  if (fileName === undefined) {
    throw new SafePathError("bad-name");
  }

  // Only looks, so all of it runs again after a wait.
  return retryWhileLocked(async () => {
    let current = realRoot;
    let missingFrom = folderNames.length;
    for (const [index, folderName] of folderNames.entries()) {
      const next = join(current, folderName);
      if ((await lookAtFolder(next)) === null) {
        missingFrom = index;
        break;
      }
      current = next;
    }

    let target: WriteTarget = { kind: "missing" };
    if (missingFrom === folderNames.length) {
      try {
        const info = await lstat(join(current, fileName));
        if (!info.isFile()) {
          throw new SafePathError("not-a-file");
        }
        target = { kind: "file", mode: info.mode & 0o777 };
      } catch (error) {
        if (!isMissingError(error)) {
          throw error;
        }
      }
    }

    return {
      existingFolder: current,
      missingFolders: folderNames.slice(missingFrom),
      fileName,
      target,
    };
  }, isPassing);
}

/**
 * Creates plan.missingFolders one level at a time, re-checking each with
 * lstat. Returns the target's folder. A folder that is gone again when looked
 * at throws with code ENOENT, so a caller can start over.
 */
export async function createFolders(plan: WritePlan): Promise<string> {
  let current = plan.existingFolder;
  for (const folderName of plan.missingFolders) {
    const parent = current;
    const folder = join(parent, folderName);
    current = folder;
    const recheck = async (afterWait: boolean): Promise<void> => {
      if (afterWait) {
        await refuseNewLink(parent, "not-a-real-folder");
      }
    };
    await retryWhileLocked(async (afterWait) => {
      await recheck(afterWait);
      await mkdir(folder);
    });
    const made = await retryWhileLocked(async (afterWait) => {
      await recheck(afterWait);
      return lookAtFolder(folder);
    }, isPassing);
    // Another process deleted it in between: a race, not a sign of tampering.
    // A link or a file there is refused by the look itself.
    if (made === null) {
      throw Object.assign(new Error("A new folder is already gone."), {
        code: "ENOENT",
      });
    }
  }
  return current;
}

/**
 * Temp file in folder, then rename onto folder/name. The data is flushed to
 * disk before the rename unless `durable` is false (default true).
 */
export async function writeFileAtomic(
  folder: string,
  name: string,
  data: string | Uint8Array,
  mode: number,
  options?: { readonly durable?: boolean },
): Promise<void> {
  const durable = options?.durable ?? true;
  const temp = join(folder, tempName());
  try {
    const handle = await retryWhileLocked(async (afterWait) => {
      if (afterWait) {
        await refuseNewLink(folder, "not-a-real-folder");
      }
      return open(temp, "wx", mode);
    });
    try {
      await handle.chmod(mode);
      if (typeof data === "string") {
        await handle.writeFile(data, "utf8");
      } else {
        await handle.writeFile(data);
      }
      if (durable) {
        await handle.sync();
      }
    } finally {
      await handle.close();
    }
    await retryWhileLocked(() => rename(temp, join(folder, name)));
  } catch (error) {
    await rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
}

/**
 * One step of a delete inside `folder`. Looks for a link on the way right
 * before every try, so a link that lands during the delete can take one name
 * with it at most. Waits while the name is locked. undefined when it is
 * already gone.
 */
async function deleteStep<T>(
  realRoot: string,
  folder: string,
  step: () => Promise<T>,
): Promise<T | undefined> {
  return retryWhileLocked(async () => {
    try {
      await refuseNewLink(folder, "not-a-real-folder", realRoot);
      return await step();
    } catch (error) {
      if (isMissingError(error)) {
        return undefined;
      }
      throw error;
    }
    // A folder that looks odd while it is being deleted gets another look.
  }, isPassing);
}

/** Deletes a real folder and what it holds. Links inside go as links. */
async function deleteFolder(realRoot: string, folder: string): Promise<void> {
  const parent = dirname(folder);
  const entries = await deleteStep(realRoot, parent, async () => {
    // It was listed before its neighbours were deleted: it may be a link by now.
    if ((await lookAtFolder(folder)) === null) {
      return [];
    }
    return readdir(folder, { withFileTypes: true });
  });
  for (const entry of entries ?? []) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      await deleteFolder(realRoot, path);
    } else {
      await deleteStep(realRoot, folder, () => unlink(path));
    }
  }
  await deleteStep(realRoot, parent, () => rmdir(folder));
}

/**
 * Deletes root/path and everything under it. Does nothing when it is missing.
 * Every segment, the last included, must be a real folder, never a link.
 * Links found inside are removed as links, never followed.
 */
export async function removeFolderTree(
  realRoot: string,
  path: RelativePath,
): Promise<void> {
  checkRelativePath(path);
  const folder = await retryWhileLocked(async () => {
    let current = realRoot;
    for (const name of path) {
      current = join(current, name);
      if ((await lookAtFolder(current)) === null) {
        return undefined;
      }
    }
    return current;
  }, isPassing);
  if (folder !== undefined) {
    await deleteFolder(realRoot, folder);
  }
}

/**
 * Removes root/path when it is a regular file. false when it or a folder on
 * the way is missing. Every folder on the way must be a real folder
 * (SafePathError "not-a-real-folder"); a target that is a link or not a regular
 * file throws SafePathError "not-a-file" and is left alone.
 */
export async function removeFile(
  realRoot: string,
  path: RelativePath,
): Promise<boolean> {
  checkRelativePath(path);
  const fileName = path[path.length - 1];
  if (fileName === undefined) {
    throw new SafePathError("bad-name");
  }
  // The checks repeat on every try: a link may appear during the wait.
  return retryWhileLocked(async () => {
    let current = realRoot;
    for (const name of path.slice(0, -1)) {
      current = join(current, name);
      if ((await lookAtFolder(current)) === null) {
        return false;
      }
    }
    const file = join(current, fileName);
    try {
      const info = await lstat(file);
      if (!info.isFile()) {
        throw new SafePathError("not-a-file");
      }
      await unlink(file);
      return true;
    } catch (error) {
      if (isMissingError(error)) {
        return false;
      }
      throw error;
    }
  }, isPassing);
}

/**
 * Names inside root/path, sorted by code unit. undefined when it is missing.
 * Every segment, the last included, must be a real folder, never a link
 * (SafePathError "not-a-real-folder").
 */
export async function listFolder(
  realRoot: string,
  path: RelativePath,
): Promise<readonly string[] | undefined> {
  checkRelativePath(path);
  // Only looks, so all of it runs again after a wait.
  return retryWhileLocked(async () => {
    let current = realRoot;
    for (const name of path) {
      current = join(current, name);
      if ((await lookAtFolder(current)) === null) {
        return undefined;
      }
    }
    try {
      const names = await readdir(current);
      return names.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    } catch (error) {
      if (isMissingError(error)) {
        return undefined;
      }
      throw error;
    }
  }, isPassing);
}
