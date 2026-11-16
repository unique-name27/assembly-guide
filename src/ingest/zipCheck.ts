/**
 * Is a zip file (a workbook, a Word document) whole? Neither reader library checks the checksums
 * a zip carries, so a file with one changed byte would be read as if nothing had happened, with a
 * part number or a quantity that is not the author's. This walks the zip's own list of entries,
 * unpacks each one and compares its checksum (CRC-32) and its size with what the list says.
 *
 * Pure: bytes in, yes or no out. Nothing is kept and nothing leaves the page.
 */
import { inflateSync } from 'fflate';

let table: Uint32Array | null = null;
function crcTable(): Uint32Array {
  if (table) return table;
  const made = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    made[n] = c >>> 0;
  }
  table = made;
  return made;
}

/** The CRC-32 of some bytes, as a zip stores it. */
export function crc32(bytes: Uint8Array): number {
  const t = crcTable();
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = (t[(crc ^ (bytes[i] ?? 0)) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const u16 = (bytes: Uint8Array, at: number): number => (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8);
const u32 = (bytes: Uint8Array, at: number): number => (u16(bytes, at) | (u16(bytes, at + 2) << 16)) >>> 0;

const END = 0x06054b50;
const ENTRY = 0x02014b50;
const LOCAL = 0x04034b50;
/** The most a zip of this tool's size limit can sensibly unpack to; more than this is refused. */
const MOST_UNPACKED = 200 * 1024 * 1024;

/**
 * True when every entry of the zip unpacks to the size and the checksum its list states. False
 * for a zip that is cut short, has a changed byte, or whose list cannot be followed. An entry this
 * cannot judge (encrypted, a packing method other than "stored" and "deflate", the 64-bit form)
 * is passed over: the reader library then says what it makes of it.
 */
export function zipIsWhole(bytes: Uint8Array): boolean {
  // The end record is in the last 64 KiB and a bit.
  let end = -1;
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 22 - 0xffff); at--) {
    if (u32(bytes, at) === END) {
      end = at;
      break;
    }
  }
  if (end < 0) return false;
  const count = u16(bytes, end + 10);
  let at = u32(bytes, end + 16);
  if (count === 0xffff || at === 0xffffffff) return true; // the 64-bit form: not judged here
  let unpacked = 0;
  for (let n = 0; n < count; n++) {
    if (at + 46 > bytes.length || u32(bytes, at) !== ENTRY) return false;
    const flags = u16(bytes, at + 8);
    const method = u16(bytes, at + 10);
    const crc = u32(bytes, at + 16);
    const packedSize = u32(bytes, at + 20);
    const size = u32(bytes, at + 24);
    const nameLength = u16(bytes, at + 28);
    const extraLength = u16(bytes, at + 30);
    const commentLength = u16(bytes, at + 32);
    const local = u32(bytes, at + 42);
    at += 46 + nameLength + extraLength + commentLength;
    if (packedSize === 0xffffffff || size === 0xffffffff || local === 0xffffffff) continue;
    if (flags & 1 || (method !== 0 && method !== 8)) continue;
    if (local + 30 > bytes.length || u32(bytes, local) !== LOCAL) return false;
    const start = local + 30 + u16(bytes, local + 26) + u16(bytes, local + 28);
    if (start + packedSize > bytes.length) return false;
    unpacked += size;
    if (unpacked > MOST_UNPACKED) return false;
    const packed = bytes.subarray(start, start + packedSize);
    let data: Uint8Array;
    try {
      data = method === 0 ? packed : inflateSync(packed, { out: new Uint8Array(size) });
    } catch {
      return false;
    }
    if (data.length !== size || crc32(data) !== crc) return false;
  }
  return true;
}
