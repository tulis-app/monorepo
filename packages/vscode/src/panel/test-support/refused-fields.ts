// Breaks the fields of a good message one at a time, to show that a message
// check looks at every one of them.

const MISSING = Symbol("missing");

/** A copy of the value with the field at the end of the path changed. */
function changed(
  value: unknown,
  path: readonly string[],
  bad: unknown,
): unknown {
  const [key, ...rest] = path;
  if (key === undefined) {
    return bad;
  }
  const fields = new Map<string, unknown>(
    typeof value === "object" && value !== null ? Object.entries(value) : [],
  );
  // A mistyped path would break nothing, and so prove nothing.
  if (!fields.has(key)) {
    throw new Error(`The good message has no field "${key}".`);
  }
  if (rest.length === 0 && bad === MISSING) {
    fields.delete(key);
  } else {
    fields.set(key, changed(fields.get(key), rest, bad));
  }
  return Array.isArray(value)
    ? [...fields.values()]
    : Object.fromEntries(fields);
}

function shown(bad: unknown): string {
  if (bad === MISSING) {
    return "missing";
  }
  if (typeof bad === "string" && bad.length > 20) {
    return `${String(bad.length)} characters`;
  }
  return typeof bad === "number" ? String(bad) : JSON.stringify(bad);
}

/**
 * Takes each field away, then gives it each of its wrong values, and names
 * the changes that the check let through. An optional field is not taken away.
 */
export function acceptedBreaks(
  parse: (value: unknown) => unknown,
  good: object,
  wrong: Readonly<Record<string, readonly unknown[]>>,
  optional: readonly string[] = [],
): string[] {
  const accepted =
    parse(good) === undefined ? ["the good message is refused"] : [];
  for (const [path, values] of Object.entries(wrong)) {
    const taken = optional.includes(path) ? [] : [MISSING];
    for (const bad of [...taken, ...values]) {
      if (parse(changed(good, path.split("."), bad)) !== undefined) {
        accepted.push(`${path}: ${shown(bad)}`);
      }
    }
  }
  return accepted;
}
