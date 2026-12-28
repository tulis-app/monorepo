/**
 * Windows can refuse a call on a file or folder while another program has it
 * open, and it keeps a deleted name, refusing calls on it, until everyone has
 * let go. A moment later the same call works or finds nothing.
 */

const LOCKED_RETRY_DELAYS_MS: readonly number[] = [50, 100, 200];

/** True for the two codes such a refusal comes with. */
export function isLocked(error: unknown): boolean {
  if (!(error instanceof Error) || !("code" in error)) {
    return false;
  }
  return error.code === "EPERM" || error.code === "EBUSY";
}

/**
 * Runs `action`, and again after each wait while it fails with a passing
 * error. After the last wait the error comes back unchanged. `afterWait` is
 * true from the second run on: anything checked before the action has to be
 * checked again then, because a link may have appeared during the wait.
 */
export async function retryWhileLocked<T>(
  action: (afterWait: boolean) => Promise<T>,
  isPassing: (error: unknown) => boolean = isLocked,
): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await action(attempt > 0);
    } catch (error) {
      const wait = LOCKED_RETRY_DELAYS_MS[attempt];
      if (!isPassing(error) || wait === undefined) {
        throw error;
      }
      await new Promise<void>((resolve) => {
        setTimeout(resolve, wait);
      });
    }
  }
}
