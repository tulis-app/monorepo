import type { ResourceLimits } from "node:worker_threads";

/**
 * How the editor's background worker is started.
 *
 * Each page check makes a lot of data that is only needed for a moment. This
 * makes the space for such data small (Node's own size is 48 MB), so Node
 * cleans up more often. On 1,700 docs, about a third of the long sessions we
 * measured without it went over 500 MB. With it, all but one of about 45
 * stayed at 480 MB or less, at about the same speed. Larger sizes (24 and 96)
 * went over more often, so measure many sessions before changing the number.
 *
 * This is not a limit on total memory, so a big repo can't crash on it. Never
 * add maxOldGenerationSizeMb here: that one is such a limit.
 */
export const WORKER_LIMITS: Readonly<ResourceLimits> = Object.freeze({
  maxYoungGenerationSizeMb: 12,
});
