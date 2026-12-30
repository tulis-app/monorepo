import { gunzipSync } from "node:zlib";

export interface TarEntry {
  /** As the tarball names it, so it may be unsafe. */
  readonly path: string;
  readonly kind: "file" | "link" | "other";
  readonly content: Buffer;
}

const BLOCK = 512;
const MAX_UNPACKED_BYTES = 64 * 1024 * 1024;

const KINDS = new Map<string, TarEntry["kind"]>([
  ["0", "file"],
  ["\0", "file"],
  ["1", "link"],
  ["2", "link"],
]);

function textAt(block: Buffer, start: number, length: number): string {
  const field = block.subarray(start, start + length);
  const end = field.indexOf(0);
  return field.toString("utf8", 0, end === -1 ? field.length : end);
}

function sizeOf(header: Buffer): number {
  const text = textAt(header, 124, 12).trim();
  if (!/^[0-7]+$/.test(text)) throw new Error("The tarball has a bad size.");
  return Number.parseInt(text, 8);
}

/** The path in an extended header, whose records read "<length> key=value\n". */
function extendedPath(records: Buffer): string | undefined {
  let path: string | undefined;
  let start = 0;
  while (start < records.length) {
    const space = records.indexOf(" ", start);
    const length = Number(records.toString("utf8", start, space));
    const end = start + length;
    if (space === -1 || end <= space || records[end - 1] !== 0x0a) {
      throw new Error("The tarball has a bad extended header.");
    }
    const record = records.toString("utf8", space + 1, end - 1);
    // Another record, such as a second size, could make npm read other files
    // than we do.
    if (!record.startsWith("path=")) {
      throw new Error(
        "The tarball has more than a path in an extended header.",
      );
    }
    path = record.slice("path=".length);
    start = end;
  }
  return path;
}

/** The entries of a .tgz file, read in memory: nothing is unpacked to disk. */
export function readTarball(packed: Buffer): TarEntry[] {
  const tar = gunzipSync(packed, { maxOutputLength: MAX_UNPACKED_BYTES });
  const entries: TarEntry[] = [];
  let longPath: string | undefined;
  let offset = 0;
  while (offset + BLOCK <= tar.length) {
    const header = tar.subarray(offset, offset + BLOCK);
    if (header.every((byte) => byte === 0)) {
      // npm reads on after one empty block, so nothing may follow it.
      if (tar.subarray(offset).every((byte) => byte === 0)) return entries;
      throw new Error("The tarball has data after its end.");
    }
    const size = sizeOf(header);
    const start = offset + BLOCK;
    if (start + size > tar.length) break;
    const content = tar.subarray(start, start + size);
    offset = start + Math.ceil(size / BLOCK) * BLOCK;

    const type = String.fromCharCode(header[156] ?? 0);
    if (type === "x") {
      longPath = extendedPath(content);
    } else if (type === "L") {
      longPath = textAt(content, 0, content.length);
    } else {
      // Only the POSIX format keeps the start of a long path here.
      const prefix =
        textAt(header, 257, 6) === "ustar" ? textAt(header, 345, 155) : "";
      const name = textAt(header, 0, 100);
      const path = longPath ?? (prefix === "" ? name : `${prefix}/${name}`);
      entries.push({ path, kind: KINDS.get(type) ?? "other", content });
      longPath = undefined;
    }
  }
  throw new Error("The tarball is cut short.");
}
