import { mkdir, readFile, writeFile } from "node:fs/promises";
const dir = new URL("../.references/", import.meta.url);
await mkdir(dir, { recursive: true });
const doc = await readFile(
  new URL("../docs/sinhala-strokes.md", import.meta.url),
  "utf8",
);
const urls = Array.from(
  doc.matchAll(/\]\((https:\/\/[^)#]+)(?:#[^)]*)?\)/g),
  (m) => m[1],
);
const files = new Map();
for (const url of urls) {
  const path = new URL(url).pathname;
  if (path.endsWith("/ED192569.pdf")) files.set("FSI-ED192569.pdf", url);
  else if (path.includes("akuru-nuwana-2"))
    files.set("NIE-Akuru-Nuwana-2.pdf", url);
  else if (path.endsWith("/695ccf6302841.pdf"))
    files.set("NIE-Grade1-Mawbasa.pdf", url);
  else if (/\/U0D[0-9A-F]{2}\.json$/.test(path))
    files.set(path.split("/").pop(), url);
}
let valid = 0;
for (const [name, url] of files) {
  const file = new URL(name, dir);
  try {
    let data = await readFile(file).catch((err) => {
      if (err.code !== "ENOENT") throw err;
      return null;
    });
    const missing = !data;
    if (missing) {
      const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error("HTTP " + r.status);
      data = Buffer.from(await r.arrayBuffer());
    }
    if (name.endsWith(".pdf")) {
      if (data.toString("ascii", 0, 5) !== "%PDF-")
        throw new Error("Invalid PDF");
    } else {
      const { letter, strokes } = JSON.parse(data.toString("utf8"));
      if (
        letter !== String.fromCodePoint(parseInt(name.slice(1, 5), 16)) ||
        !strokes?.length
      )
        throw new Error("Unexpected stroke data");
    }
    if (missing) await writeFile(file, data, { flag: "wx" });
    valid++;
  } catch (err) {
    console.error(name, err.message, url);
    process.exitCode = 1;
  }
}
console.log(valid + "/" + files.size + " references available in .references/");
