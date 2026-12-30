// Reads a .vsix, which is a zip file, without trusting anything in it. Only
// the plain shape that the packing tool writes is accepted.
import { crc32, inflateRawSync } from "node:zlib";
import { shown } from "../packages/check-files.ts";

export interface VsixEntry {
  /** Relative, with "/" separators, and no part that leads elsewhere. */
  readonly path: string;
  readonly content: Buffer;
}

export const MAX_VSIX_BYTES = 20 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 64 * 1024 * 1024;
const MAX_ENTRIES = 1000;

const END_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const DESCRIPTOR_SIGNATURE = 0x08074b50;
const END_LENGTH = 22;
const CENTRAL_LENGTH = 46;
const LOCAL_LENGTH = 30;
const DESCRIPTOR_LENGTH = 16;

const DESCRIPTOR_FLAG = 0x0008;
const UTF8_FLAG = 0x0800;
const STORED = 0;
const DEFLATED = 8;
const FILE_TYPE = 0o170000;
const PLAIN_FILE = 0o100000;

function bad(why: string): Error {
  return new Error(`The .vsix ${why}.`);
}

/** Refuses a name that could lead out of the folder it is unpacked into. */
function checkName(name: string): void {
  const unsafe =
    /[^\x20-\x7e]|[\\:]/.test(name) ||
    name.split("/").some((part) => ["", ".", ".."].includes(part));
  if (unsafe) throw bad(`has an unsafe path: ${shown(name)}`);
}

interface Listed {
  readonly path: string;
  readonly flags: number;
  readonly method: number;
  readonly crc: number;
  readonly packed: number;
  readonly size: number;
  readonly offset: number;
}

/** The list of files at the end of the zip, and where it starts. */
function readList(zip: Buffer): { files: Listed[]; start: number } {
  const end = zip.length - END_LENGTH;
  if (
    end < 0 ||
    zip.readUInt32LE(end) !== END_SIGNATURE ||
    zip.readUInt16LE(end + 20) !== 0
  ) {
    throw bad("is cut short, or has something after its end");
  }
  const count = zip.readUInt16LE(end + 10);
  const length = zip.readUInt32LE(end + 12);
  const start = zip.readUInt32LE(end + 16);
  if (
    zip.readUInt32LE(end + 4) !== 0 ||
    zip.readUInt16LE(end + 8) !== count ||
    count > MAX_ENTRIES ||
    start + length !== end
  ) {
    throw bad("has a bad list of files");
  }

  const files: Listed[] = [];
  let at = start;
  for (let i = 0; i < count; i += 1) {
    if (
      at + CENTRAL_LENGTH > end ||
      zip.readUInt32LE(at) !== CENTRAL_SIGNATURE
    ) {
      throw bad("has a bad list of files");
    }
    const flags = zip.readUInt16LE(at + 8);
    const method = zip.readUInt16LE(at + 10);
    const nameLength = zip.readUInt16LE(at + 28);
    const path = zip.toString(
      "utf8",
      at + CENTRAL_LENGTH,
      at + CENTRAL_LENGTH + nameLength,
    );
    checkName(path);
    // An extra field can give a file a second name, which some tools use.
    if (zip.readUInt16LE(at + 30) !== 0 || zip.readUInt16LE(at + 32) !== 0) {
      throw bad(`has extra data for ${path}`);
    }
    if ((flags & ~(DESCRIPTOR_FLAG | UTF8_FLAG)) !== 0) {
      throw bad(`has an encrypted or unusual file: ${path}`);
    }
    if (method !== STORED && method !== DEFLATED) {
      throw bad(`packs ${path} in an unknown way`);
    }
    const type = (zip.readUInt32LE(at + 38) >>> 16) & FILE_TYPE;
    if (type !== 0 && type !== PLAIN_FILE) {
      throw bad(`has a link or other special file: ${path}`);
    }
    files.push({
      path,
      flags,
      method,
      crc: zip.readUInt32LE(at + 16),
      packed: zip.readUInt32LE(at + 20),
      size: zip.readUInt32LE(at + 24),
      offset: zip.readUInt32LE(at + 42),
    });
    at += CENTRAL_LENGTH + nameLength;
  }
  if (at !== end) throw bad("has a bad list of files");
  return { files, start };
}

/**
 * Checks the header in front of a file against the list, and returns where the
 * packed bytes start and where the next file must start.
 */
function findData(zip: Buffer, file: Listed, limit: number) {
  const { path, offset, packed, flags } = file;
  const name = Buffer.from(path);
  const data = offset + LOCAL_LENGTH + name.length;
  const described = (flags & DESCRIPTOR_FLAG) !== 0;
  const next = data + packed + (described ? DESCRIPTOR_LENGTH : 0);
  if (next > limit || zip.readUInt32LE(offset) !== LOCAL_SIGNATURE) {
    throw bad(`has a bad size or place for ${path}`);
  }
  // With a descriptor, the numbers follow the data instead.
  const numbers = described ? data + packed + 4 : offset + 14;
  if (
    zip.readUInt16LE(offset + 6) !== flags ||
    zip.readUInt16LE(offset + 8) !== file.method ||
    zip.readUInt16LE(offset + 26) !== name.length ||
    zip.readUInt16LE(offset + 28) !== 0 ||
    !zip.subarray(offset + LOCAL_LENGTH, data).equals(name) ||
    (described && zip.readUInt32LE(data + packed) !== DESCRIPTOR_SIGNATURE) ||
    zip.readUInt32LE(numbers) !== file.crc ||
    zip.readUInt32LE(numbers + 4) !== packed ||
    zip.readUInt32LE(numbers + 8) !== file.size
  ) {
    throw bad(`says two different things about ${path}`);
  }
  return { data, next };
}

/** Whole data can't lose its last byte, unless something was added to it. */
function canUnpack(packed: Buffer, size: number): boolean {
  try {
    inflateRawSync(packed, { maxOutputLength: Math.max(size, 1) });
    return true;
  } catch {
    return false;
  }
}

function unpack(packed: Buffer, file: Listed): Buffer {
  let content = packed;
  if (file.method === DEFLATED) {
    try {
      // Stops at the listed size, however far the data would unpack.
      content = inflateRawSync(packed, {
        maxOutputLength: Math.max(file.size, 1),
      });
    } catch {
      throw bad(`has a bad size or bad data for ${file.path}`);
    }
    if (canUnpack(packed.subarray(0, -1), file.size)) {
      throw bad(`has something hidden behind ${file.path}`);
    }
  }
  if (content.length !== file.size || crc32(content) !== file.crc) {
    throw bad(`has a bad size or bad data for ${file.path}`);
  }
  return content;
}

/** Every file in the .vsix, or an error when anything about it is unusual. */
export function readVsix(zip: Buffer): VsixEntry[] {
  if (zip.length > MAX_VSIX_BYTES) throw bad("is too large");
  const { files, start } = readList(zip);
  const unpacked = files.reduce((total, file) => total + file.size, 0);
  if (unpacked > MAX_UNPACKED_BYTES) throw bad("unpacks to too much");

  // Windows and macOS treat names that differ only in case as the same file.
  const seen = new Set<string>();
  for (const { path } of files) {
    const key = path.toLowerCase();
    if (seen.has(key)) throw bad(`holds ${path} twice`);
    seen.add(key);
  }

  // The files must fill the space before the list, with no gap or overlap,
  // so that no tool can find another file in between.
  let expected = 0;
  const entries = [...files]
    .sort((a, b) => a.offset - b.offset)
    .map((file) => {
      if (file.offset !== expected) throw bad(`has a gap before ${file.path}`);
      const { data, next } = findData(zip, file, start);
      expected = next;
      const content = unpack(zip.subarray(data, data + file.packed), file);
      return { path: file.path, content };
    });
  if (expected !== start) throw bad("has something between its files");
  return entries;
}
