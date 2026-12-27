import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Pull } from "./pull-commits.ts";
import { requireRefreshed } from "./saved-data.ts";

const PULL: Pull = {
  commit: "c1",
  changed: [
    { path: "docs/a.md", blobId: "new-a" },
    { path: "docs/b.md", blobId: "new-b" },
  ],
};
const UNCHANGED = { path: "docs/c.md", blobId: "old-c" };

const folders: string[] = [];

afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

/** A folder whose saved index holds `docs`, `analysed` of them read again. */
function savedIndex(docs: readonly object[], analysed: number): string {
  const dir = mkdtempSync(join(tmpdir(), "saved-data-test-"));
  folders.push(dir);
  const indexes = join(dir, ".git", "tulis", "cache", "indexes");
  mkdirSync(indexes, { recursive: true });
  writeFileSync(
    join(indexes, `${PULL.commit}.json`),
    JSON.stringify({ data: { docs, stats: { analysed } } }),
  );
  return dir;
}

describe("requireRefreshed", () => {
  it("accepts an index that read only the changed docs again", async () => {
    const dir = savedIndex([...PULL.changed, UNCHANGED], 2);
    await expect(requireRefreshed(dir, PULL)).resolves.toBeUndefined();
  });

  it("refuses an index that was built from nothing", async () => {
    const dir = savedIndex([...PULL.changed, UNCHANGED], 3);
    await expect(requireRefreshed(dir, PULL)).rejects.toThrow("did not change");
  });

  it("refuses an index that still holds the old text of one doc", async () => {
    const old = { path: "docs/b.md", blobId: "old-b" };
    const dir = savedIndex([{ ...PULL.changed[0] }, old, UNCHANGED], 2);
    await expect(requireRefreshed(dir, PULL)).rejects.toThrow("did not change");
  });
});
