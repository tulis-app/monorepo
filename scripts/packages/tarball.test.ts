import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { readTarball } from "./tarball.ts";

/** One entry as tar writes it: a 512-byte header, then the padded content. */
function entry(name: string, type: string, content = "", prefix = ""): Buffer {
  const header = Buffer.alloc(512);
  header.write(name, 0);
  header.write(Buffer.byteLength(content).toString(8).padStart(11, "0"), 124);
  header.write(type, 156);
  header.write("ustar", 257);
  header.write(prefix, 345);
  const body = Buffer.alloc(Math.ceil(Buffer.byteLength(content) / 512) * 512);
  body.write(content);
  return Buffer.concat([header, body]);
}

function tarball(...entries: Buffer[]): Buffer {
  return gzipSync(Buffer.concat([...entries, Buffer.alloc(1024)]));
}

describe("readTarball", () => {
  it("reads names, kinds and content", () => {
    const read = readTarball(
      tarball(
        entry("package/a.js", "0", "one"),
        entry("package/b.js", "2"),
        entry("package/hard.js", "1"),
        // npm ignores the size of a folder, so a folder is never accepted.
        entry("package/c", "5"),
      ),
    );
    expect(
      read.map(({ path, kind, content }) => [path, kind, content.toString()]),
    ).toEqual([
      ["package/a.js", "file", "one"],
      ["package/b.js", "link", ""],
      ["package/hard.js", "link", ""],
      ["package/c", "other", ""],
    ]);
  });

  it("reads the whole of a long name, however it is written", () => {
    const read = readTarball(
      tarball(
        entry("a.js", "0", "", "package/start"),
        entry("x", "x", "24 path=package/long.js\n"),
        entry("cut", "0"),
        entry("x", "L", "package/longer.js\0"),
        entry("cut", "0"),
        entry("package/next.js", "0"),
      ),
    );
    expect(read.map(({ path }) => path)).toEqual([
      "package/start/a.js",
      "package/long.js",
      "package/longer.js",
      "package/next.js",
    ]);
  });

  it.each([
    ["is cut short", gzipSync(entry("package/a.js", "0", "one"))],
    ["hides a second size", tarball(entry("x", "x", "10 size=9\n"))],
    [
      "goes on after an empty block",
      tarball(Buffer.alloc(512), entry("package/a.js", "0", "one")),
    ],
  ])("refuses a tarball that %s", (_, packed) => {
    expect(() => readTarball(packed)).toThrow(/tarball/);
  });
});
