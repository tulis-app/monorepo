import { crc32, deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { MAX_VSIX_BYTES, readVsix } from "./vsix.ts";

interface Made {
  readonly path: string;
  readonly content?: string;
  /** The Unix file type and rights. */
  readonly mode?: number;
  /** A size the headers claim instead of the true one. */
  readonly size?: number;
  /** Writes the sizes after the data, as the packing tool does for files. */
  readonly described?: boolean;
  /** Bytes put behind the packed data and counted as a part of it. */
  readonly hidden?: string;
}

interface Change {
  readonly file?: number;
  readonly list?: number;
  readonly end?: number;
  readonly add: number;
}

/** A zip laid out as the packing tool writes it. */
function zip(...files: Made[]): Buffer {
  const bodies: Buffer[] = [];
  const list: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const { path, content = "text", mode = 0o100644, described } = file;
    const name = Buffer.from(path);
    const packed = Buffer.concat([
      deflateRawSync(content),
      Buffer.from(file.hidden ?? ""),
    ]);
    const numbers = Buffer.alloc(12);
    numbers.writeUInt32LE(crc32(content), 0);
    numbers.writeUInt32LE(packed.length, 4);
    numbers.writeUInt32LE(file.size ?? Buffer.byteLength(content), 8);
    const flags = described === true ? 8 : 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(8, 8);
    if (described !== true) numbers.copy(local, 14);
    local.writeUInt16LE(name.length, 26);
    const descriptor = Buffer.alloc(described === true ? 16 : 0);
    if (described === true) {
      descriptor.writeUInt32LE(0x08074b50, 0);
      numbers.copy(descriptor, 4);
    }
    const body = Buffer.concat([local, name, packed, descriptor]);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(8, 10);
    numbers.copy(central, 16);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE((mode << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);

    bodies.push(body);
    list.push(central, name);
    offset += body.length;
  }
  const listed = Buffer.concat(list);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(listed.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...bodies, listed, end]);
}

describe("readVsix", () => {
  it("reads names and content, with sizes before or after the data", () => {
    const read = readVsix(
      zip(
        { path: "[Content_Types].xml", content: "one" },
        { path: "extension/a.js", content: "", described: true },
      ),
    );
    expect(read.map((e) => [e.path, e.content.toString()])).toEqual([
      ["[Content_Types].xml", "one"],
      ["extension/a.js", ""],
    ]);
  });

  it.each([
    ["extension/../outside.js", "unsafe path"],
    ["/extension/a.js", "unsafe path"],
    ["extension\\a.js", "unsafe path"],
    ["C:/a.js", "unsafe path"],
    ["extension/folder/", "unsafe path"],
  ])("refuses the path %s", (path, why) => {
    expect(() => readVsix(zip({ path }))).toThrow(why);
  });

  it("refuses the same file twice, in any letter case", () => {
    const twice = zip({ path: "a.js" }, { path: "A.js" });
    expect(() => readVsix(twice)).toThrow("twice");
  });

  it("refuses a link", () => {
    const link = zip({ path: "a.js", mode: 0o120777 });
    expect(() => readVsix(link)).toThrow("link");
  });

  it.each([
    ["smaller than the data", 1, "bad size"],
    ["larger than the data", 5000, "bad size"],
    ["beyond the limit", 100 * 1024 * 1024, "too much"],
  ])("refuses a size %s", (_, size, why) => {
    const lying = zip({ path: "a.js", size });
    expect(() => readVsix(lying)).toThrow(why);
  });

  it("refuses too many files, and too large a file", () => {
    const names = Array.from({ length: 1001 }, (_, i) => ({
      path: `f${String(i)}`,
    }));
    expect(() => readVsix(zip(...names))).toThrow("bad list");
    const large = Buffer.alloc(MAX_VSIX_BYTES + 1);
    expect(() => readVsix(large)).toThrow("too large");
  });

  // Each row adds a number to the byte at a place in the header before the
  // file, in the list, or in the end record.
  it.each([
    ["is encrypted", { file: 6, list: 8, add: 1 }, "encrypted"],
    ["is packed in another way", { file: 8, list: 10, add: 4 }, "unknown way"],
    ["has an extra field", { list: 30, add: 1 }, "extra data"],
    ["has a comment", { list: 32, add: 1 }, "extra data"],
    ["does not match its checksum", { file: 14, list: 16, add: 1 }, "bad data"],
    ["has other flags in front", { file: 7, add: 8 }, "two different things"],
    [
      "has another method in front",
      { file: 8, add: 1 },
      "two different things",
    ],
    [
      "has another checksum in front",
      { file: 14, add: 1 },
      "two different things",
    ],
    [
      "has another packed size in front",
      { file: 18, add: 1 },
      "two different things",
    ],
    ["has another size in front", { file: 22, add: 1 }, "two different things"],
    ["is in a zip with a bad end", { end: 0, add: 1 }, "cut short"],
    ["is in a zip in several parts", { end: 4, add: 1 }, "bad list"],
    ["is in a zip with a comment", { end: 20, add: 1 }, "after its end"],
  ])("refuses a file that %s", (_, change, why) => {
    const { file, list, end, add }: Change = change;
    const changed = zip({ path: "a.js" });
    const endAt = changed.length - 22;
    const listAt = changed.readUInt32LE(endAt + 16);
    const places = [
      file,
      list === undefined ? undefined : listAt + list,
      end === undefined ? undefined : endAt + end,
    ].filter((place) => place !== undefined);
    for (const place of places) {
      changed.writeUInt8((changed.readUInt8(place) + add) % 256, place);
    }
    expect(() => readVsix(changed)).toThrow(why);
  });

  it("refuses a file that is cut short or has more after it", () => {
    const whole = zip({ path: "a.js" });
    for (const changed of [
      whole.subarray(0, -1),
      whole.subarray(1),
      Buffer.concat([whole, Buffer.from("more")]),
    ]) {
      expect(() => readVsix(changed)).toThrow(/\.vsix/);
    }
  });

  it("refuses bytes hidden between the files", () => {
    const first = zip({ path: "a.js" });
    const both = zip({ path: "a.js" }, { path: "b.js" });
    const listAt = first.readUInt32LE(first.length - 22 + 16);
    const hidden = Buffer.from("hidden");
    const changed = Buffer.concat([
      both.subarray(0, listAt),
      hidden,
      both.subarray(listAt),
    ]);
    // Moves the second file and the list along by what was put in.
    const end = changed.length - 22;
    const start = changed.readUInt32LE(end + 16) + hidden.length;
    changed.writeUInt32LE(start, end + 16);
    const second = start + 46 + "a.js".length;
    changed.writeUInt32LE(listAt + hidden.length, second + 42);
    expect(() => readVsix(changed)).toThrow("gap");
  });

  it("refuses bytes hidden before the list", () => {
    const whole = zip({ path: "a.js" });
    const listAt = whole.readUInt32LE(whole.length - 22 + 16);
    const changed = Buffer.concat([
      whole.subarray(0, listAt),
      Buffer.from("x"),
      whole.subarray(listAt),
    ]);
    changed.writeUInt32LE(listAt + 1, changed.length - 22 + 16);
    expect(() => readVsix(changed)).toThrow("between its files");
  });

  it("refuses bytes hidden behind a file's own data", () => {
    const changed = zip({ path: "a.js", hidden: "x" });
    expect(() => readVsix(changed)).toThrow("something hidden");
  });

  it("refuses a name in front of a file that differs from the list", () => {
    const changed = zip({ path: "a.js" });
    changed.write("b", 30);
    expect(() => readVsix(changed)).toThrow("two different things");
  });
});
