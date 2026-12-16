import {
  curvatureSeg,
  derivSeg,
  evalSeg,
  lengthAtT,
  tangentSeg,
  tAtLength,
  type PathSeg,
} from "./bezier.ts";
import type { XY } from "./model";

type Bend = { at: number; angle: number };
const rotation = (a: XY, b: XY) =>
  Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);

// A reversal can also live inside a single quadratic/cubic. Solve for a
// stationary point on one axis, then require both velocities to vanish.
function cusps(seg: PathSeg): number[] {
  if (seg.kind === "L") return [];
  const start = derivSeg(seg, 0),
    mid = derivSeg(seg, 0.5),
    end = derivSeg(seg, 1);
  const span = (i: number) =>
    Math.max(Math.abs(start[i]), Math.abs(mid[i]), Math.abs(end[i]));
  const i = span(0) > span(1) ? 0 : 1;
  const a = 2 * (end[i] + start[i] - 2 * mid[i]),
    b = end[i] - start[i] - a,
    c = start[i];
  const det = b * b - 4 * a * c;
  const roots =
    Math.abs(a) < 1e-9
      ? Math.abs(b) < 1e-9
        ? []
        : [-c / b]
      : det <= 0
        ? []
        : [(-b - Math.sqrt(det)) / (2 * a), (-b + Math.sqrt(det)) / (2 * a)];
  return roots.filter(
    (t) =>
      t > 1e-6 &&
      t < 1 - 1e-6 &&
      Math.hypot(...derivSeg(seg, t)) < 1e-7 * span(i),
  );
}

function bendsAlong(parts: PathSeg[]) {
  const bends: Bend[] = [];
  let offset = 0;
  for (const [i, part] of parts.entries()) {
    if (i) {
      const prev = parts[i - 1];
      const end = prev.p.at(-1)!;
      const gap =
        prev.subpath !== part.subpath &&
        Math.hypot(end[0] - part.p[0][0], end[1] - part.p[0][1]) > 0.01;
      const angle = gap
        ? Math.PI
        : Math.abs(rotation(tangentSeg(prev, 1), tangentSeg(part, 0)));
      if (angle >= 0.6) bends.push({ at: offset, angle });
    }
    for (const t of cusps(part))
      bends.push({ at: offset + lengthAtT(part, part.lut, t), angle: Math.PI });
    offset += part.length;
  }
  return bends.sort((a, b) => a.at - b.at);
}

// Loop annotations never interrupt the velocity profile. Require both a
// sustained signed turn and a return near its origin, for either direction.
function loopEnds(points: XY[], tangents: XY[], runs: number[], step: number) {
  const ends: number[] = [];
  let origin = 0,
    turn = 0;
  for (let i = 1; i < points.length; i++) {
    if (runs[i] !== runs[i - 1]) {
      origin = i;
      turn = 0;
      continue;
    }
    const delta = rotation(tangents[i - 1], tangents[i]);
    if (turn * delta < 0 && Math.abs(delta) > Math.abs(turn)) {
      origin = i - 1;
      turn = 0;
    }
    turn += delta;
    if (Math.abs(turn) < 1.85 * Math.PI) continue;
    // Drop any straight lead-in while retaining nearly a full revolution.
    while (origin < i - 2) {
      const rest = turn - rotation(tangents[origin], tangents[origin + 1]);
      if (Math.abs(rest) < 1.85 * Math.PI) break;
      turn = rest;
      origin++;
    }
    const gap = Math.hypot(
      points[i][0] - points[origin][0],
      points[i][1] - points[origin][1],
    );
    if (gap <= Math.max(step, (i - origin) * step * 0.12)) {
      ends.push((i + 0.5) / points.length);
      origin = i;
      turn = 0;
    }
  }
  return ends;
}

// Uniform arc-length cells keep the result independent of SVG command density.
// Smooth through tangent joins, but never borrow curvature across a corner.
export function motionProfile(
  parts: PathSeg[],
  length: number,
  manual: number[],
) {
  const count = Math.min(1600, Math.max(6, Math.ceil(length / 2)));
  const step = length / count;
  const bends = bendsAlong(parts);
  const points: XY[] = [],
    tangents: XY[] = [],
    runs: number[] = [],
    curvature: number[] = [];
  let part = 0,
    offset = 0,
    run = 0;
  for (let i = 0; i < count && parts.length; i++) {
    const at = (i + 0.5) * step;
    while (part + 1 < parts.length && offset + parts[part].length < at)
      offset += parts[part++].length;
    while (run < bends.length && bends[run].at <= at) run++;
    const seg = parts[part];
    const t = tAtLength(seg, seg.lut, at - offset);
    points.push(evalSeg(seg, t));
    tangents.push(tangentSeg(seg, t));
    runs.push(run);
    curvature.push(Math.abs(curvatureSeg(seg, t)));
  }
  const loops = loopEnds(points, tangents, runs, step);
  const weights = new Float64Array(count).fill(1);
  for (let i = 0; i < curvature.length; i++) {
    // A local radius estimate narrows the filter on small loops. The existing
    // curvature kernel caps singular samples at 0.25 in drawing units.
    const radius = Math.min(
      14,
      Math.max(4, 0.32 / Math.max(0.001, curvature[i])),
    );
    const reach = Math.ceil(radius / step);
    let sum = 0,
      mass = 0;
    for (
      let j = Math.max(0, i - reach);
      j <= Math.min(count - 1, i + reach);
      j++
    ) {
      if (runs[j] !== runs[i]) continue;
      const x = ((i - j) * step) / radius;
      if (Math.abs(x) >= 1) continue;
      const w = (1 - x * x) ** 2;
      sum += w * curvature[j];
      mass += w;
    }
    // Regularized two-thirds power law, expressed as time per distance.
    weights[i] = Math.cbrt(1 + (25 * sum) / mass);
  }
  // A corner is a local speed dip. Overlapping cues use the strongest one
  // instead of repeatedly slowing the pen at the same location.
  function slow(at: number, width: number, amount: number) {
    const first = Math.max(0, Math.floor((at - width) / step));
    const last = Math.min(count - 1, Math.floor((at + width) / step));
    for (let i = first; i <= last; i++) {
      const x = ((i + 0.5) * step - at) / width;
      if (Math.abs(x) < 1)
        weights[i] = Math.max(weights[i], 1 + amount * (1 - x * x) ** 2);
    }
  }
  for (const { at, angle } of bends) {
    const sharpness = angle / Math.PI;
    slow(at, 10 + 18 * sharpness, 0.35 + 1.65 * sharpness);
  }
  for (const fraction of manual) slow(fraction * length, 22, 2.4);
  return { weights, loops, turns: bends.map((b) => b.at / length) };
}
