import { cpSync } from "node:fs";
import { createTestRepo, type TestRepo } from "./git-repo.js";

export interface RepoTemplate {
  /** A new repo holding a copy of the built one, its cache included. */
  copy(): Promise<TestRepo>;
  /** Call once, after the last copy is made. Copies clean up themselves. */
  cleanup(): Promise<void>;
}

/**
 * Builds a repo once per test file and gives every test its own copy, so no
 * test can change what another sees. A command run inside `build` fills the
 * cache, and the copies keep it.
 */
export function repoTemplate(build: () => Promise<TestRepo>): RepoTemplate {
  let built: Promise<TestRepo> | undefined;
  return {
    async copy() {
      built ??= build();
      const source = await built;
      const repo = await createTestRepo();
      // Without this a relative link in the copy would point into the source.
      cpSync(source.dir, repo.dir, {
        recursive: true,
        verbatimSymlinks: true,
      });
      return repo;
    },
    async cleanup() {
      // A failed build has already given its error to every caller of `copy`.
      await built?.then(
        (repo) => {
          repo.cleanup();
        },
        () => undefined,
      );
      built = undefined;
    },
  };
}
