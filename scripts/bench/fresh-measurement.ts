// The freshness check on its own: has `main` moved since the saved index was
// built, and if not, load that index.
import type { buildIndex } from "@tulis-app/pena";
import { createBenchGit } from "./bench-git.ts";
import { createCorpusCopy, type CorpusCopy } from "./corpus-copy.ts";
import type { Measurement, Target } from "./harness.ts";

export interface FreshOptions {
  readonly name: string;
  readonly description: string;
  readonly corpusDir: string;
  readonly configYaml: string;
  readonly runs: number;
  readonly target: Target;
  /** Default: Pena's buildIndex. Tests replace it. */
  readonly build?: typeof buildIndex;
}

/** `buildIndex` again and again on a copy whose index is already saved. */
export function createFreshMeasurement(options: FreshOptions): Measurement {
  let build = options.build;
  let copy: CorpusCopy | undefined;
  let settings: Parameters<typeof buildIndex>[0] | undefined;
  return {
    name: options.name,
    description: options.description,
    target: options.target,
    warmups: 2,
    iterations: options.runs,
    async setup() {
      // Loaded here, so that no other measurement's memory counts the engine.
      const pena = await import("@tulis-app/pena");
      build ??= pena.buildIndex;
      const created = await createCorpusCopy({
        corpusDir: options.corpusDir,
        configYaml: options.configYaml,
        runGit: createBenchGit(),
      });
      try {
        const runner = pena.createGitRunner(await pena.findGit(), created.dir);
        const { config, groups } = await pena.loadTeamSetup(created.dir);
        settings = { runner, config, groups, refresh: "auto" };
        await pena.buildIndex(settings);
      } catch (error) {
        await created.remove();
        throw error;
      }
      copy = created;
    },
    async run() {
      if (settings === undefined || build === undefined) {
        throw new Error("The measurement was not set up");
      }
      const { freshness } = await build(settings);
      if (freshness !== "unchanged") {
        throw new Error(
          `The saved index was not used: the index was "${freshness}", not "unchanged"`,
        );
      }
    },
    async teardown() {
      await copy?.remove();
    },
  };
}
