import type { XY, RouteSegment } from "./model";

export type LineSeg = { kind: "L"; p: [XY, XY] };
export type QuadSeg = { kind: "Q"; p: [XY, XY, XY] };
export type CubicSeg = { kind: "C"; p: [XY, XY, XY, XY] };
export type BezierSeg = LineSeg | QuadSeg | CubicSeg;

export type PathSeg = BezierSeg & {
  pathId: number;
  segId: number;
  subpath: number;
  length: number;
  lut: number[];
};

const dist = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lerp = (a: XY, b: XY, t: number): XY => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];

// 5-point Gauss-Legendre nodes and weights on [-1, 1]
const GL_X = [
  -0.906179845938664,
  -0.5384693101056831,
  0,
  0.5384693101056831,
  0.906179845938664,
];
const GL_W = [
  0.2369268850561891,
  0.4786286704993665,
  0.5688888888888889,
  0.4786286704993665,
  0.2369268850561891,
];

export function evalSeg(seg: BezierSeg, t: number): XY {
  const u = 1 - t;
  if (seg.kind === "L") {
    const [p0, p1] = seg.p;
    return [u * p0[0] + t * p1[0], u * p0[1] + t * p1[1]];
  }
  if (seg.kind === "Q") {
    const [p0, p1, p2] = seg.p;
    const uu = u * u,
      ut2 = 2 * u * t,
      tt = t * t;
    return [
      uu * p0[0] + ut2 * p1[0] + tt * p2[0],
      uu * p0[1] + ut2 * p1[1] + tt * p2[1],
    ];
  }
  const [p0, p1, p2, p3] = seg.p;
  const uu = u * u,
    tt = t * t;
  const a = uu * u,
    b = 3 * uu * t,
    c = 3 * u * tt,
    d = tt * t;
  return [
    a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
    a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
  ];
}

export function derivSeg(seg: BezierSeg, t: number): XY {
  const u = 1 - t;
  if (seg.kind === "L") {
    const [p0, p1] = seg.p;
    return [p1[0] - p0[0], p1[1] - p0[1]];
  }
  if (seg.kind === "Q") {
    const [p0, p1, p2] = seg.p;
    return [
      2 * u * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]),
      2 * u * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]),
    ];
  }
  const [p0, p1, p2, p3] = seg.p;
  const a = 3 * u * u,
    b = 6 * u * t,
    c = 3 * t * t;
  return [
    a * (p1[0] - p0[0]) + b * (p2[0] - p1[0]) + c * (p3[0] - p2[0]),
    a * (p1[1] - p0[1]) + b * (p2[1] - p1[1]) + c * (p3[1] - p2[1]),
  ];
}

export function secondDerivSeg(seg: BezierSeg, t: number): XY {
  if (seg.kind === "L") return [0, 0];
  if (seg.kind === "Q") {
    const [p0, p1, p2] = seg.p;
    return [
      2 * (p2[0] - 2 * p1[0] + p0[0]),
      2 * (p2[1] - 2 * p1[1] + p0[1]),
    ];
  }
  const [p0, p1, p2, p3] = seg.p;
  const u = 1 - t;
  return [
    6 * u * (p2[0] - 2 * p1[0] + p0[0]) + 6 * t * (p3[0] - 2 * p2[0] + p1[0]),
    6 * u * (p2[1] - 2 * p1[1] + p0[1]) + 6 * t * (p3[1] - 2 * p2[1] + p1[1]),
  ];
}

export function tangentSeg(seg: BezierSeg, t: number): XY {
  let d = derivSeg(seg, t);
  let len = Math.hypot(d[0], d[1]);
  if (len < 1e-6) {
    const eps = t < 0.5 ? 1e-3 : -1e-3;
    d = derivSeg(seg, Math.max(0, Math.min(1, t + eps)));
    len = Math.hypot(d[0], d[1]);
  }
  if (len < 1e-6) {
    const a = seg.p[0],
      b = seg.p[seg.p.length - 1];
    d = [b[0] - a[0], b[1] - a[1]];
    len = Math.hypot(d[0], d[1]) || 1;
  }
  return [d[0] / len, d[1] / len];
}

export function curvatureSeg(seg: BezierSeg, t: number): number {
  if (seg.kind === "L") return 0;
  const d1 = derivSeg(seg, t);
  const s2 = d1[0] * d1[0] + d1[1] * d1[1];
  if (s2 < 1e-8) return 0;
  const d2 = secondDerivSeg(seg, t);
  const k = (d1[0] * d2[1] - d1[1] * d2[0]) / Math.pow(s2, 1.5);
  return Math.max(-0.25, Math.min(0.25, k));
}

function glLength(seg: BezierSeg, a: number, b: number): number {
  const half = (b - a) / 2;
  const mid = (a + b) / 2;
  let sum = 0;
  for (let i = 0; i < GL_X.length; i++) {
    const d = derivSeg(seg, mid + half * GL_X[i]);
    sum += GL_W[i] * Math.hypot(d[0], d[1]);
  }
  return half * sum;
}

export function segArcLength(seg: BezierSeg, t0 = 0, t1 = 1): number {
  if (t1 <= t0) return 0;
  if (seg.kind === "L") return dist(seg.p[0], seg.p[1]) * (t1 - t0);
  const mid = (t0 + t1) / 2;
  return glLength(seg, t0, mid) + glLength(seg, mid, t1);
}

const LUT_STEPS = 32;

export function buildSegLut(seg: BezierSeg): number[] {
  const lut = new Array<number>(LUT_STEPS + 1);
  lut[0] = 0;
  for (let i = 1; i <= LUT_STEPS; i++) {
    lut[i] = lut[i - 1] + segArcLength(seg, (i - 1) / LUT_STEPS, i / LUT_STEPS);
  }
  return lut;
}

export function lengthAtT(seg: BezierSeg, lut: number[], t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return lut[lut.length - 1];
  if (seg.kind === "L") return lut[lut.length - 1] * t;
  const f = t * LUT_STEPS;
  const idx = Math.floor(f);
  const t0 = idx / LUT_STEPS;
  return lut[idx] + segArcLength(seg, t0, t);
}

export function tAtLength(seg: BezierSeg, lut: number[], s: number): number {
  const total = lut[lut.length - 1];
  if (s <= 0 || total <= 1e-9) return 0;
  if (s >= total) return 1;
  if (seg.kind === "L") return s / total;
  let lo = 0,
    hi = LUT_STEPS;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (lut[mid] <= s) lo = mid;
    else hi = mid;
  }
  const sLo = lut[lo],
    sHi = lut[hi];
  let tLo = lo / LUT_STEPS,
    tHi = hi / LUT_STEPS;
  let t =
    sHi > sLo ? tLo + ((s - sLo) / (sHi - sLo)) * (tHi - tLo) : tLo;
  // Bisection + Newton refinement for tight parameter precision
  for (let iter = 0; iter < 6; iter++) {
    const cur = sLo + segArcLength(seg, lo / LUT_STEPS, t);
    const err = cur - s;
    if (Math.abs(err) < 1e-5) break;
    if (err < 0) tLo = t;
    else tHi = t;
    const d = derivSeg(seg, t);
    const speed = Math.hypot(d[0], d[1]);
    const next = speed > 1e-5 ? t - err / speed : (tLo + tHi) / 2;
    t = next > tLo && next < tHi ? next : (tLo + tHi) / 2;
  }
  return t;
}

export function splitSeg(seg: BezierSeg, t: number): [BezierSeg, BezierSeg] {
  if (seg.kind === "L") {
    const [p0, p1] = seg.p;
    const m = lerp(p0, p1, t);
    return [
      { kind: "L", p: [p0, m] },
      { kind: "L", p: [m, p1] },
    ];
  }
  if (seg.kind === "Q") {
    const [p0, p1, p2] = seg.p;
    const a = lerp(p0, p1, t);
    const b = lerp(p1, p2, t);
    const m = lerp(a, b, t);
    return [
      { kind: "Q", p: [p0, a, m] },
      { kind: "Q", p: [m, b, p2] },
    ];
  }
  const [p0, p1, p2, p3] = seg.p;
  const a = lerp(p0, p1, t);
  const b = lerp(p1, p2, t);
  const c = lerp(p2, p3, t);
  const d = lerp(a, b, t);
  const e = lerp(b, c, t);
  const m = lerp(d, e, t);
  return [
    { kind: "C", p: [p0, a, d, m] },
    { kind: "C", p: [m, e, c, p3] },
  ];
}

export function reverseSeg(seg: BezierSeg): BezierSeg {
  if (seg.kind === "L") return { kind: "L", p: [seg.p[1], seg.p[0]] };
  if (seg.kind === "Q")
    return { kind: "Q", p: [seg.p[2], seg.p[1], seg.p[0]] };
  return { kind: "C", p: [seg.p[3], seg.p[2], seg.p[1], seg.p[0]] };
}

/**
 * Exact De Casteljau subdivision and optional reversal.
 * Preserves the exact mathematical Bézier geometry without polyline approximation.
 */
export function subdivideSeg(
  seg: BezierSeg,
  fromT: number,
  toT: number,
  reversed?: boolean,
): BezierSeg {
  const isRev = reversed ?? toT < fromT;
  const lo = Math.max(0, Math.min(1, Math.min(fromT, toT)));
  const hi = Math.max(0, Math.min(1, Math.max(fromT, toT)));
  let cur: BezierSeg = seg;
  if (lo > 1e-6 && hi < 1 - 1e-6) {
    const [, right] = splitSeg(seg, lo);
    const u = (hi - lo) / (1 - lo);
    cur = splitSeg(right, Math.max(0, Math.min(1, u)))[0];
  } else if (lo > 1e-6) {
    cur = splitSeg(seg, lo)[1];
  } else if (hi < 1 - 1e-6) {
    cur = splitSeg(seg, hi)[0];
  }
  return isRev ? reverseSeg(cur) : cur;
}

const TOKEN_RE = /[MLCQHVSTZmlcqhvstz]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;

export function parseSvgPath(d: string, pathId = 0): PathSeg[] {
  const tokens = d.match(TOKEN_RE) ?? [];
  const segs: PathSeg[] = [];
  let i = 0;
  let cmd = "";
  let cur: XY = [0, 0];
  let start: XY = [0, 0];
  let prevCtrl: XY | null = null;
  let subpath = -1;

  const num = () => Number(tokens[i++]);
  const push = (seg: BezierSeg) => {
    const lut = buildSegLut(seg);
    const length = lut[lut.length - 1];
    if (length < 1e-6) return;
    segs.push({
      ...seg,
      pathId,
      segId: segs.length,
      subpath: Math.max(0, subpath),
      length,
      lut,
    });
  };

  while (i < tokens.length) {
    if (/^[a-z]$/i.test(tokens[i])) {
      cmd = tokens[i++];
    }
    const rel = cmd === cmd.toLowerCase();
    const op = cmd.toUpperCase();
    const pt = (x: number, y: number): XY =>
      rel ? [cur[0] + x, cur[1] + y] : [x, y];

    if (op === "M") {
      const p = pt(num(), num());
      cur = p;
      start = p;
      subpath++;
      prevCtrl = null;
      cmd = rel ? "l" : "L";
    } else if (op === "L") {
      const p = pt(num(), num());
      push({ kind: "L", p: [cur, p] });
      cur = p;
      prevCtrl = null;
    } else if (op === "H") {
      const x = num();
      const p: XY = [rel ? cur[0] + x : x, cur[1]];
      push({ kind: "L", p: [cur, p] });
      cur = p;
      prevCtrl = null;
    } else if (op === "V") {
      const y = num();
      const p: XY = [cur[0], rel ? cur[1] + y : y];
      push({ kind: "L", p: [cur, p] });
      cur = p;
      prevCtrl = null;
    } else if (op === "Q") {
      const c1 = pt(num(), num());
      const p = pt(num(), num());
      push({ kind: "Q", p: [cur, c1, p] });
      prevCtrl = c1;
      cur = p;
    } else if (op === "T") {
      const c1: XY = prevCtrl
        ? [2 * cur[0] - prevCtrl[0], 2 * cur[1] - prevCtrl[1]]
        : cur;
      const p = pt(num(), num());
      push({ kind: "Q", p: [cur, c1, p] });
      prevCtrl = c1;
      cur = p;
    } else if (op === "C") {
      const c1 = pt(num(), num());
      const c2 = pt(num(), num());
      const p = pt(num(), num());
      push({ kind: "C", p: [cur, c1, c2, p] });
      prevCtrl = c2;
      cur = p;
    } else if (op === "S") {
      const c1: XY = prevCtrl
        ? [2 * cur[0] - prevCtrl[0], 2 * cur[1] - prevCtrl[1]]
        : cur;
      const c2 = pt(num(), num());
      const p = pt(num(), num());
      push({ kind: "C", p: [cur, c1, c2, p] });
      prevCtrl = c2;
      cur = p;
    } else if (op === "Z") {
      if (dist(cur, start) > 1e-6) {
        push({ kind: "L", p: [cur, start] });
      }
      cur = start;
      prevCtrl = null;
      cmd = "";
    } else {
      break;
    }
  }
  return segs;
}

const fmt = (n: number) => {
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? "0" : String(r);
};
const fmtPt = (p: XY) => `${fmt(p[0])} ${fmt(p[1])}`;

/**
 * Serializes exact Bézier segments to an SVG `d` string.
 * Disconnected segments start a new `M` subpath — never synthesizing artificial lines.
 */
export function serializeSegments(
  segs: BezierSeg[],
  joinTol = 1.5,
  bridgeTol = 0,
): string {
  if (!segs.length) return "";
  const parts: string[] = [];
  let prevEnd: XY | null = null;
  for (const seg of segs) {
    const start = seg.p[0];
    const end = seg.p[seg.p.length - 1];
    const gap = prevEnd ? dist(prevEnd, start) : Infinity;
    if (!prevEnd || gap > Math.max(joinTol, bridgeTol)) {
      parts.push("M " + fmtPt(start));
    } else if (gap > joinTol) {
      parts.push("L " + fmtPt(start));
    }
    if (seg.kind === "L") {
      parts.push("L " + fmtPt(seg.p[1]));
    } else if (seg.kind === "Q") {
      parts.push("Q " + fmtPt(seg.p[1]) + " " + fmtPt(seg.p[2]));
    } else {
      parts.push(
        "C " + fmtPt(seg.p[1]) + " " + fmtPt(seg.p[2]) + " " + fmtPt(seg.p[3]),
      );
    }
    prevEnd = end;
  }
  return parts.join(" ");
}

export function routeToBezierSegments(
  routeSegments: RouteSegment[],
  parsedBase: PathSeg[][],
): BezierSeg[] {
  const out: BezierSeg[] = [];
  for (const r of routeSegments) {
    const seg = parsedBase[r.sourcePathId]?.[r.sourceSegmentId];
    if (!seg) continue;
    if (Math.abs(r.toT - r.fromT) < 1e-5) continue;
    out.push(subdivideSeg(seg, r.fromT, r.toT, r.reversed));
  }
  return out;
}

export function routeToSvgPath(
  routeSegments: RouteSegment[],
  parsedBase: PathSeg[][],
  joinTol = 1.5,
  bridgeTol = 0,
): string {
  return serializeSegments(
    routeToBezierSegments(routeSegments, parsedBase),
    joinTol,
    bridgeTol,
  );
}

export function pathTotalLength(d: string): number {
  const segs = parseSvgPath(d);
  let total = 0;
  for (const s of segs) total += s.length;
  return total;
}

export function samplePathPoints(
  d: string,
  spacing = 3,
  limit = 1600,
): XY[] {
  return sampleSegments(parseSvgPath(d), spacing, limit);
}

export function sampleSegments(segs: PathSeg[], spacing = 3, limit = 1600): XY[] {
  if (!segs.length) return [];
  const cum: number[] = [0];
  for (const s of segs) cum.push(cum[cum.length - 1] + s.length);
  const total = cum[cum.length - 1];
  if (total < 1e-6) return [segs[0].p[0], segs[0].p[segs[0].p.length - 1]];
  const n = Math.max(1, Math.min(limit, Math.ceil(total / spacing)));
  const out: XY[] = new Array(n + 1);
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const target = (total * i) / n;
    while (k < segs.length - 1 && cum[k + 1] < target) k++;
    const seg = segs[k];
    const t = tAtLength(seg, seg.lut, target - cum[k]);
    out[i] = evalSeg(seg, t);
  }
  return out;
}
