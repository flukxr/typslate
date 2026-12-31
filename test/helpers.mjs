import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { inflateRawSync } from "node:zlib";

/** 1×1 PNG, enough for Typst to lay out the figure. */
const PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

/** Copies the sample document into a fresh temporary project. */
export async function sampleProject(t) {
  const dir = await mkdtemp(path.join(tmpdir(), "typslate-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await copyFile(
    new URL("./fixtures/sample.typ", import.meta.url),
    path.join(dir, "sample.typ"),
  );
  await writeFile(path.join(dir, "pixel.png"), PIXEL_PNG);
  return { dir, input: path.join(dir, "sample.typ") };
}

/** Reads one entry of a ZIP archive (enough for DOCX produced by `docx`). */
export function zipEntry(archive, name) {
  const buffer = Buffer.from(archive);
  let offset = 0;
  while (
    offset + 30 <= buffer.length &&
    buffer.readUInt32LE(offset) === 0x04034b50
  ) {
    const method = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const entryName = buffer.toString(
      "utf8",
      offset + 30,
      offset + 30 + nameLength,
    );
    const start = offset + 30 + nameLength + extraLength;
    const data = buffer.subarray(start, start + compressedSize);
    if (entryName === name) {
      return (method === 8 ? inflateRawSync(data) : data).toString("utf8");
    }
    offset = start + compressedSize;
  }
  return undefined;
}
