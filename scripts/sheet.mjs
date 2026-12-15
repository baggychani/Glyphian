// Draft review sheet: node --experimental-strip-types scripts/sheet.mjs ගපරබල
// Draws each letter's centerline at the studio weight over a faint Noto Sans
// Sinhala glyph, marks phase ends, prints per-command length fractions, and
// writes .references/sheet.html and .references/sheet.png (via headless Edge or Chrome).
import { writeFile, readFile, access } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { letters } from "../src/data/sinhala.ts";

const want = [...(process.argv[2] ?? "")];
const list = letters.filter((l) => l.paths.length && (!want.length || want.includes(l.char)));

// Length of each command in a path made of M, C and L (absolute) commands.
function segments(d) {
  const t = d.match(/[MCL]|-?\d+(\.\d+)?/g);
  const out = [];
  let i = 0, x = 0, y = 0, cmd = "";
  while (i < t.length) {
    if (/[MCL]/.test(t[i])) cmd = t[i++];
    if (cmd === "M") { x = +t[i++]; y = +t[i++]; continue; }
    if (cmd === "L") {
      const nx = +t[i++], ny = +t[i++];
      out.push(Math.hypot(nx - x, ny - y)); x = nx; y = ny; continue;
    }
    const p = [x, y, +t[i++], +t[i++], +t[i++], +t[i++], +t[i++], +t[i++]];
    let len = 0, px = x, py = y;
    for (let k = 1; k <= 200; k++) {
      const s = k / 200, u = 1 - s;
      const qx = u*u*u*p[0] + 3*u*u*s*p[2] + 3*u*s*s*p[4] + s*s*s*p[6];
      const qy = u*u*u*p[1] + 3*u*u*s*p[3] + 3*u*s*s*p[5] + s*s*s*p[7];
      len += Math.hypot(qx - px, qy - py); px = qx; py = qy;
    }
    out.push(len); x = p[6]; y = p[7];
  }
  return out;
}

for (const l of list) {
  const rows = l.paths.map((d, i) => {
    const seg = segments(d), total = seg.reduce((a, b) => a + b, 0);
    let acc = 0;
    const fr = seg.map((s) => ((acc += s) / total).toFixed(3));
    return `  path ${i} len ${total.toFixed(0)} ends ${fr.join(" ")}`;
  });
  console.log(l.char, JSON.stringify(l.phaseEnds) + "\n" + rows.join("\n"));
}

const font = await readFile(new URL("../node_modules/@fontsource-variable/noto-sans-sinhala/files/noto-sans-sinhala-sinhala-wght-normal.woff2", import.meta.url));
const cells = list.map((l) => `
<figure><svg viewBox="0 0 500 400">
<line x1="0" x2="500" y1="100" y2="100"/><line x1="0" x2="500" y1="150" y2="150"/><line x1="0" x2="500" y1="300" y2="300"/>
<text x="250" y="300">${l.char}</text>
${l.paths.map((d, i) => `<path class="ink" d="${d}" data-ends="${(l.phaseEnds[i] ?? []).join(",")}"/>`).join("")}
</svg><figcaption>${l.char} ${l.code}</figcaption></figure>`).join("");
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:N;src:url(data:font/woff2;base64,${font.toString("base64")})}
body{margin:0;display:flex;flex-wrap:wrap;background:#fff;font:14px sans-serif}
figure{margin:4px;width:300px}svg{width:300px;height:240px;border:1px solid #ddd}
line{stroke:#9cf;stroke-width:1}text{font-family:N;font-size:330px;text-anchor:middle;fill:#e8e8e8}
.ink{fill:none;stroke:#222;stroke-width:21;stroke-linecap:round;stroke-linejoin:round;opacity:.85}
.dot{fill:#e33}.start{fill:#2a2}</style>${cells}
<script>for(const p of document.querySelectorAll('.ink')){const L=p.getTotalLength(),s=p.ownerSVGElement;
const mk=(f,c)=>{const q=p.getPointAtLength(L*f),e=document.createElementNS('http://www.w3.org/2000/svg','circle');e.setAttribute('cx',q.x);e.setAttribute('cy',q.y);e.setAttribute('r',7);e.setAttribute('class',c);s.append(e)};
mk(0,'start');for(const f of p.dataset.ends.split(',').filter(Boolean))if(+f<1)mk(+f,'dot')}</script>`;
const out = fileURLToPath(new URL("../.references/sheet.html", import.meta.url));
await writeFile(out, html);
const browsers = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
];
for (const b of browsers) {
  try { await access(b); } catch { continue; }
  const cols = Math.min(list.length, 6), rowsN = Math.ceil(list.length / cols);
  execFileSync(b, ["--headless", "--disable-gpu", `--window-size=${cols * 316 + 30},${rowsN * 280}`,
    `--screenshot=${out.replace(/html$/, "png")}`, "file:///" + out.replace(/\\/g, "/")], { stdio: "ignore" });
  console.log("sheet", out.replace(/html$/, "png"));
  break;
}
