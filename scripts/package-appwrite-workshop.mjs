import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

const output = process.argv[2];
if (!output) throw new Error("Provide an archive output path.");

const paths = {
  "index.js": "../appwrite/workshop/index.js",
  "package.json": "../appwrite/workshop/package.json",
  "workshop.cjs": "../cloudbase/functions/atelier-workshop-pilot/workshop.js",
};
const entries = await Promise.all(Object.entries(paths).map(async ([name, path]) => {
  const data = await readFile(new URL(path, import.meta.url));
  const header = Buffer.alloc(512);
  header.write(name, 0, "ascii");
  header.write("0000644\0", 100, "ascii");
  header.write("0000000\0", 108, "ascii");
  header.write("0000000\0", 116, "ascii");
  header.write(data.length.toString(8).padStart(11, "0") + "\0", 124, "ascii");
  header.write("00000000000\0", 136, "ascii");
  header.fill(32, 148, 156);
  header.write("0", 156, "ascii");
  header.write("ustar\0", 257, "ascii");
  header.write("00", 263, "ascii");
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  header.write(checksum.toString(8).padStart(6, "0") + "\0 ", 148, "ascii");
  return Buffer.concat([header, data, Buffer.alloc((512 - data.length % 512) % 512)]);
}));
await writeFile(resolve(output), gzipSync(Buffer.concat([...entries, Buffer.alloc(1024)])));
