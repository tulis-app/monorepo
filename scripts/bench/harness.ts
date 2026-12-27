export interface Measurement {
  /** Lower-case id with hyphens, for example "index-first-kubernetes". */
  readonly name: string;
  /** One plain sentence saying what is measured. */
  readonly description: string;
  /** Untimed runs before timing starts. 0 or more. */
  readonly warmups: number;
  /** Timed runs. 1 or more. */
  readonly iterations: number;
  /** Untimed. Called once, before the first warmup. */
  setup?(): void | Promise<void>;
  /** Untimed. Called before every warmup and every timed run. */
  beforeEach?(): void | Promise<void>;
  /** What this measurement has to stay under, when there is a target. */
  readonly target?: Target;
  /** Untimed. Called once, after the last timed run and before teardown. */
  readSizeBytes?(): number | Promise<number>;
  /** Untimed. Called once at the end, always when `setup` succeeded, even when a run throws. */
  teardown?(): void | Promise<void>;
  run(): void | Promise<void>;
}

export const TARGET_KINDS = [
  "median",
  "p95",
  "max",
  "peak-memory",
  "size",
] as const;

export interface Target {
  /** Which figure of the result has to stay under the limit. */
  readonly of: (typeof TARGET_KINDS)[number];
  /** Milliseconds for a time, bytes for memory and size. */
  readonly limit: number;
}

export interface TimingSummary {
  readonly runs: number;
  readonly minMs: number;
  readonly medianMs: number;
  /** The 95th percentile, by nearest rank. */
  readonly p95Ms: number;
  readonly maxMs: number;
}

export interface MeasurementResult {
  readonly name: string;
  readonly description: string;
  readonly timing: TimingSummary;
  /** Peak resident memory of the whole process, in bytes. */
  readonly peakMemoryBytes: number;
  /** Only for a measurement that reads a size. */
  readonly sizeBytes?: number;
  readonly target?: Target;
}

const NAME_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Throws if `samples` is empty. Median of an even count is the mean of the two middle values. Does not mutate the input. */
export function summariseTimings(samples: readonly number[]): TimingSummary {
  if (samples.length === 0) {
    throw new Error("samples must not be empty");
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const low = sorted[middle - 1] ?? 0;
  const high = sorted[middle] ?? 0;
  const medianMs = sorted.length % 2 === 1 ? high : (low + high) / 2;
  const p95Rank = Math.ceil((95 * sorted.length) / 100);
  return {
    runs: sorted.length,
    minMs: sorted[0] ?? 0,
    medianMs,
    p95Ms: sorted[p95Rank - 1] ?? 0,
    maxMs: sorted[sorted.length - 1] ?? 0,
  };
}

function validateMeasurement(measurement: Measurement): void {
  if (measurement.name.length > 100 || !NAME_PATTERN.test(measurement.name)) {
    throw new Error(
      'name must be lower-case letters, digits and single hyphens, for example "index-first-kubernetes"',
    );
  }
  if (!Number.isInteger(measurement.warmups) || measurement.warmups < 0) {
    throw new Error("warmups must be an integer of 0 or more");
  }
  if (!Number.isInteger(measurement.iterations) || measurement.iterations < 1) {
    throw new Error("iterations must be an integer of 1 or more");
  }
  const { target } = measurement;
  if (target?.of === "size" && measurement.readSizeBytes === undefined) {
    throw new Error("a size target needs readSizeBytes");
  }
}

function defaultPeakMemoryBytes(): number {
  // Node reports maxRSS in kilobytes.
  return process.resourceUsage().maxRSS * 1024;
}

/** Validates the measurement, runs setup, warmups, then timed iterations one after another (awaiting each), and returns the result. */
export async function runMeasurement(
  measurement: Measurement,
  now: () => number = () => performance.now(),
  readPeakMemoryBytes: () => number = defaultPeakMemoryBytes,
): Promise<MeasurementResult> {
  validateMeasurement(measurement);

  await measurement.setup?.();

  const samples: number[] = [];
  let sizeBytes: number | undefined;
  try {
    for (let i = 0; i < measurement.warmups; i++) {
      await measurement.beforeEach?.();
      await measurement.run();
    }
    for (let i = 0; i < measurement.iterations; i++) {
      await measurement.beforeEach?.();
      const start = now();
      await measurement.run();
      samples.push(now() - start);
    }
    sizeBytes = await measurement.readSizeBytes?.();
  } catch (error) {
    // The run's error is the useful one: a teardown failure must not hide it.
    try {
      await measurement.teardown?.();
    } catch {
      // Ignored on purpose, see above.
    }
    throw error;
  }
  await measurement.teardown?.();

  return {
    name: measurement.name,
    description: measurement.description,
    timing: summariseTimings(samples),
    peakMemoryBytes: readPeakMemoryBytes(),
    ...(sizeBytes === undefined ? {} : { sizeBytes }),
    ...(measurement.target === undefined ? {} : { target: measurement.target }),
  };
}
