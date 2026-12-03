// Fuzz target for tools/lib.mjs's zip (run by run.mjs with Jazzer.js: npm run --prefix .github/quality fuzz).
// For any files, the archive reads back to the same names and bytes, with the right CRC-32 and sizes.

import { crc32, inflateRawSync } from "node:zlib";
import { zip } from "../../../tools/lib.mjs";

/**
 * Turns the input into files: the bytes are split at each 0x00, and the parts are name, data, name, data, ...
 *
 * @param {Buffer} data - the input
 * @returns {{ name: string, data: Buffer }[]} the files
 * @example files(Buffer.from("a\0hi")) // → [{ name: "a", data: <Buffer 68 69> }]
 */
function files(data) {
  const parts = [];
  let start = 0;
  for (let i = 0; i <= data.length; i++) {
    if (i === data.length || data[i] === 0) {
      parts.push(data.subarray(start, i));
      start = i + 1;
    }
  }
  const out = [];
  for (let i = 0; i + 1 < parts.length; i += 2) out.push({ name: parts[i].toString("utf8"), data: Buffer.from(parts[i + 1]) });
  return out;
}

/**
 * Reads a zip archive the way an unzip tool does: from the end record, through the central directory, to each local header.
 *
 * @param {Buffer} archive - the zip file
 * @returns {{ name: string, data: Buffer }[]} the files, in central directory order
 * @example unzip(zip([{ name: "a", data: Buffer.from("hi") }])) // → [{ name: "a", data: <Buffer 68 69> }]
 */
function unzip(archive) {
  const end = archive.length - 22;
  if (archive.readUInt32LE(end) !== 0x06054b50) throw new Error("no end record");
  const count = archive.readUInt16LE(end + 10);
  let at = archive.readUInt32LE(end + 16);
  const out = [];
  for (let i = 0; i < count; i++) {
    if (archive.readUInt32LE(at) !== 0x02014b50) throw new Error(`no central header ${i}`);
    const crc = archive.readUInt32LE(at + 16);
    const compressedSize = archive.readUInt32LE(at + 20);
    const size = archive.readUInt32LE(at + 24);
    const nameLength = archive.readUInt16LE(at + 28);
    const offset = archive.readUInt32LE(at + 42);
    const name = archive.subarray(at + 46, at + 46 + nameLength).toString("utf8");
    if (archive.readUInt32LE(offset) !== 0x04034b50) throw new Error(`no local header ${i}`);
    const start = offset + 30 + archive.readUInt16LE(offset + 26);
    const data = inflateRawSync(archive.subarray(start, start + compressedSize));
    if (data.length !== size || crc32(data) !== crc) throw new Error(`size or CRC-32 of ${JSON.stringify(name)} is wrong`);
    out.push({ name, data });
    at += 46 + nameLength;
  }
  return out;
}

/**
 * Tries one input; throws when the archive does not read back to the files (that is what the fuzzer looks for).
 *
 * @param {Buffer} data - the input
 * @example fuzz(Buffer.from("a.txt\0hello")) // → returns
 */
export function fuzz(data) {
  const input = files(data);
  const output = unzip(zip(input));
  if (output.length !== input.length) throw new Error(`${input.length} files in, ${output.length} out`);
  output.forEach((file, i) => {
    if (file.name !== input[i].name || !file.data.equals(input[i].data)) throw new Error(`file ${i} changed`);
  });
}
