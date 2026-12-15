// Points in the 500 × 400 artboard, with milliseconds from the first contact.
export type Point = [number, number, number];
export type Recording = Point[][];
export type Take = {
  id: string;
  char: string;
  created: number;
  paths: string[];
  phaseEnds: number[][];
  joinAfter: number[];
  samples?: Recording;
  manual?: boolean;
  guided?: boolean;
  script?: string;
  document?: import("./model").GlyphDocument;
  metadata?: import("./model").Metadata;
};
type XY = readonly number[];
const distance = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const round = (n: number) => Math.round(n * 100) / 100;

// Project onto a nearby guide only when the tangents agree. This limits
// jumps onto a different branch at intersections. Never change pen order.
export function guidesFor(paths: string[]) {
  const guide: number[][] = [];
  for (const d of paths) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    const length = path.getTotalLength();
    for (let i = 0; i <= length; i += 2) {
      const p = path.getPointAtLength(i),
        a = path.getPointAtLength(Math.max(0, i - 2)),
        b = path.getPointAtLength(i + 2);
      const norm = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      guide.push([p.x, p.y, (b.x - a.x) / norm, (b.y - a.y) / norm]);
    }
  }
  return guide;
}
function align(line: Point[], guide: number[][]) {
  const offsets = line.map(([x, y], i) => {
    const a = line[Math.max(i - 2, 0)],
      b = line[Math.min(line.length - 1, i + 2)];
    const len = distance(a, b) || 1,
      dx = (b[0] - a[0]) / len,
      dy = (b[1] - a[1]) / len;
    let best = 32 * 32,
      ox = 0,
      oy = 0;
    for (const [gx, gy, tx, ty] of guide) {
      const u = gx - x,
        v = gy - y;
      if (Math.abs(u) > 32 || Math.abs(v) > 32) continue;
      const score = u * u + v * v + 680 * (1 - Math.abs(dx * tx + dy * ty));
      if (score < best) {
        best = score;
        const strength = 0.82 * (1 - (score / 1024) ** 2);
        ox = strength * u;
        oy = strength * v;
      }
    }
    return [ox, oy];
  });
  return line.map(([x, y, t], i): Point => {
    const window = offsets.slice(Math.max(0, i - 2), i + 3);
    const avg = (k: number) =>
      window.reduce((sum, p) => sum + p[k], 0) / window.length;
    return [x + avg(0), y + avg(1), t];
  });
}
export function inkPath(raw: Point[], guide?: number[][]) {
  const points: Point[] = [raw[0]];
  for (let i = 1; i < raw.length; i++)
    if (distance(raw[i], points.at(-1)!) >= 1.2) points.push(raw[i]);
  const line = guide && points.length > 1 ? align(points, guide) : points;
  const xy = (a: XY) => round(a[0]) + " " + round(a[1]);
  let d = "M " + xy(line[0]);
  if (line.length === 1)
    return d + " L " + round(line[0][0] + 0.05) + " " + round(line[0][1]);
  for (let i = 1; i < line.length - 1; i++) {
    const a = line[i],
      b = line[i + 1];
    d += " Q " + xy(a) + " " + xy([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  }
  return d + " L " + xy(line.at(-1)!);
}

export function parseDraft(text: string, chars: string[]): Take {
  const obj = JSON.parse(text);
  const fail = () => {
    throw Error("Glyphian 파일을 확인해 주세요.");
  };
  if (
    obj?.format !== "glyphian-draft-v1" ||
    obj.script !== "Sinhala" ||
    !chars.includes(obj.character) ||
    String(obj.viewBox) !== "0,0,500,400"
  )
    fail();
  const { paths, phaseEnds, joinAfter = [], samples } = obj;
  if (
    !Array.isArray(paths) ||
    !paths.length ||
    paths.length > 128 ||
    !Array.isArray(phaseEnds) ||
    paths.length !== phaseEnds.length
  )
    fail();
  let count = 0;
  for (let i = 0; i < paths.length; i++) {
    const path = paths[i],
      row = phaseEnds[i];
    if (
      typeof path !== "string" ||
      !/^M\s/.test(path) ||
      !/^[MLCQ0-9.\s-]+$/.test(path)
    )
      fail();
    const tokens = path.trim().split(/\s+/);
    let j = 0;
    while (j < tokens.length) {
      const cmd = tokens[j++],
        size =
          cmd === "C"
            ? 6
            : cmd === "Q"
              ? 4
              : cmd === "L" || cmd === "M"
                ? 2
                : 0;
      if (!size || j + size > tokens.length) fail();
      for (let q = 0; q < size; q++) {
        const n = Number(tokens[j++]);
        if (!Number.isFinite(n) || Math.abs(n) > 2000) fail();
      }
    }
    if (
      tokens.length < 6 ||
      !Array.isArray(row) ||
      row.at(-1) !== 1 ||
      row.some(
        (n: number, k: number) => !Number.isFinite(n) || n <= (row[k - 1] ?? 0),
      )
    )
      fail();
    count += row.length;
  }
  if (
    count > 256 ||
    !Array.isArray(joinAfter) ||
    joinAfter.some(
      (k: number) => !Number.isInteger(k) || k < 0 || k >= paths.length - 1,
    )
  )
    fail();
  if (samples !== undefined) {
    if (!Array.isArray(samples) || samples.length !== paths.length) fail();
    let last = 0;
    for (const line of samples) {
      if (!Array.isArray(line) || line.length === 0) fail();
      for (const p of line) {
        if (
          !Array.isArray(p) ||
          p.length !== 3 ||
          !p.every(Number.isFinite) ||
          p[2] < last ||
          p[2] > 86400000 ||
          Math.abs(p[0]) > 2000 ||
          Math.abs(p[1]) > 2000
        )
          fail();
        last = p[2];
      }
    }
  }
  return {
    id: crypto.randomUUID(),
    char: obj.character,
    created: Date.now(),
    paths,
    phaseEnds,
    joinAfter,
    samples,
    guided: obj.guided === true,
    metadata: {
      verification:
        typeof obj.verification === "string" ? obj.verification : "draft",
      reference: obj.reference,
      directionReference: obj.directionReference,
      provenance: obj.provenance,
    },
  };
}
