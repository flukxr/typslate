/** Reads ZIP without dependencies. In typslate `unzipSync` of fflate would do as well. */
import { inflateRawSync } from "node:zlib";

export type Files = Map<string, Uint8Array>;

export function unzip(data: Uint8Array): Files {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let end = data.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a ZIP");
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const files: Files = new Map();
  for (let i = 0; i < count; i++) {
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const skip = view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(data.subarray(at + 46, at + 46 + nameLength));
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const raw = data.subarray(start, start + size);
    if (!name.endsWith("/")) files.set(name.replace(/^\//, ""), method === 0 ? raw : inflateRawSync(raw));
    at += 46 + nameLength + skip;
  }
  return files;
}
