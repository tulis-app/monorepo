/**
 * Wraps a slow `build` from a list, so that the result is kept for each list
 * and reused by later calls. The word list is long and each page check needs
 * the same things from it more than once. Only a frozen list is kept: one that
 * is not frozen could change afterwards, so it is built fresh each time. The
 * result is shared, so `build` must give something no caller can change. A list
 * that is no longer used is dropped with its result. A page check stopped by
 * its time limit keeps nothing half built: only a finished result is stored.
 */
export function keepForFrozenList<Item, Result extends object | string>(
  build: (list: readonly Item[]) => Result,
): (list: readonly Item[]) => Result {
  const kept = new WeakMap<readonly Item[], Result>();
  return (list) => {
    let result = kept.get(list);
    if (result === undefined) {
      result = build(list);
      if (Object.isFrozen(list)) {
        kept.set(list, result);
      }
    }
    return result;
  };
}
