import sharp from "sharp";
import { writeFile } from "node:fs/promises";
const sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];
const pngs = await Promise.all(
  sizes.map((n) =>
    sharp("public/glyphian.png")
      .resize(n, n, { fit: "contain", background: "#00000000" })
      .png()
      .toBuffer(),
  ),
);
const header = Buffer.alloc(6 + 16 * pngs.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(pngs.length, 4);
let pos = header.length;
for (const [i, data] of pngs.entries()) {
  const offset = 6 + 16 * i;
  header[offset] = header[offset + 1] = sizes[i] % 256;
  header.writeUInt16LE(1, offset + 4);
  header.writeUInt16LE(32, offset + 6);
  header.writeUInt32LE(data.length, offset + 8);
  header.writeUInt32LE(pos, offset + 12);
  pos += data.length;
}
await writeFile("public/glyphian.ico", Buffer.concat([header, ...pngs]));
await writeFile("public/icon-128.png", pngs[sizes.indexOf(128)]);
