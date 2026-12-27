import { describe, expect, it } from "vitest";
import type { MeasurementResult, Target } from "./harness.ts";
import {
  describeMachine,
  formatTable,
  reportToJson,
  resultFileName,
  type BenchReport,
} from "./report.ts";

const MB = 1024 * 1024;

const RESULTS: readonly MeasurementResult[] = [
  {
    name: "sort",
    description: "Sorts.",
    timing: { runs: 5, minMs: 1.23, medianMs: 2.5, p95Ms: 9, maxMs: 10 },
    peakMemoryBytes: 100 * MB,
  },
  {
    name: "placeholder-sort",
    description: "Sorts placeholders.",
    timing: {
      runs: 10,
      minMs: 100.04,
      medianMs: 120,
      p95Ms: 1000,
      maxMs: 1234.56,
    },
    peakMemoryBytes: 5.5 * MB,
  },
];

describe("resultFileName", () => {
  it.each([
    [
      "formats the example time",
      "2026-11-26T09:05:03.120Z",
      "2026-11-26T09-05-03Z",
    ],
    [
      "zero-pads single-digit parts",
      "2026-02-03T04:05:06.000Z",
      "2026-02-03T04-05-06Z",
    ],
  ])("%s", (_label, time, stamp) => {
    expect(resultFileName(new Date(time))).toBe(`bench-${stamp}.json`);
  });
});

describe("formatTable", () => {
  it("formats two results exactly", () => {
    const expected = [
      "Measurement       Runs  Min (ms)  Median (ms)  p95 (ms)  Max (ms)  Peak memory (MB)  Size (MB)  Target  Met",
      "----------------  ----  --------  -----------  --------  --------  ----------------  ---------  ------  ---",
      "sort                 5       1.2          2.5       9.0      10.0             100.0",
      "placeholder-sort    10     100.0        120.0    1000.0    1234.6               5.5",
      "",
    ].join("\n");
    expect(formatTable(RESULTS)).toBe(expected);
  });

  it("gives header and separator for an empty list", () => {
    expect(formatTable([])).toBe(
      [
        "Measurement  Runs  Min (ms)  Median (ms)  p95 (ms)  Max (ms)  Peak memory (MB)  Size (MB)  Target  Met",
        "-----------  ----  --------  -----------  --------  --------  ----------------  ---------  ------  ---",
        "",
      ].join("\n"),
    );
  });

  const base: MeasurementResult = {
    name: "one",
    description: "d",
    timing: { runs: 3, minMs: 1, medianMs: 20, p95Ms: 30, maxMs: 40 },
    peakMemoryBytes: 50 * MB,
    sizeBytes: 60 * MB,
  };
  const lastRow = (target: Target): string =>
    formatTable([{ ...base, target }]).split("\n")[2] ?? "";

  it.each<[Target["of"], number, string]>([
    ["median", 20, "median < 20 ms"],
    ["p95", 30, "p95 < 30 ms"],
    ["max", 40, "max < 40 ms"],
    ["peak-memory", 50 * MB, "peak-memory < 50.0 MB"],
    ["size", 60 * MB, "size < 60.0 MB"],
  ])("meets a %s target only strictly under it", (of, value, text) => {
    // At the limit is a miss, one above the value is met.
    expect(lastRow({ of, limit: value })).toMatch(new RegExp(`${text} +no$`));
    expect(lastRow({ of, limit: value + 1 })).toMatch(/ yes$/);
    expect(lastRow({ of, limit: value - 1 })).toMatch(/ no$/);
  });

  it("shows the size", () => {
    expect(lastRow({ of: "max", limit: 41 })).toContain("  60.0  ");
  });
});

describe("reportToJson", () => {
  it("round-trips and ends with exactly one newline", () => {
    const report: BenchReport = {
      formatVersion: 2,
      startedAt: "2026-11-26T09:05:03.120Z",
      tulisCommit: null,
      machine: describeMachine(),
      results: RESULTS,
    };
    const json = reportToJson(report);
    expect(JSON.parse(json)).toEqual(report);
    expect(json.endsWith("}\n")).toBe(true);
    expect(json.endsWith("\n\n")).toBe(false);
  });
});

describe("describeMachine", () => {
  it("returns fields of the right types", () => {
    const machine = describeMachine();
    expect(machine.cpuModel.length).toBeGreaterThan(0);
    expect(machine.cpuCount).toBeGreaterThanOrEqual(1);
    expect(machine.totalMemoryBytes).toBeGreaterThan(0);
    expect(machine.nodeVersion).toBe(process.version);
  });
});
