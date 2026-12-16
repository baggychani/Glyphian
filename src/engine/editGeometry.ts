import {
  parseSvgPath,
  serializeSegments,
  splitSeg,
  subdivideSeg,
  reverseSeg,
  tAtLength,
  evalSeg,
  buildSegLut,
  lengthAtT,
  type BezierSeg,
  type PathSeg,
} from "./bezier.ts";
import type { XY } from "./model";

const length = (pieces: PathSeg[]) =>
  pieces.reduce((sum, p) => sum + p.length, 0);
export const reversePath = (path: string) =>
  serializeSegments(parseSvgPath(path).reverse().map(reverseSeg), 0);

export function dividePath(d: string, fraction: number) {
  const parts = parseSvgPath(d),
    left: BezierSeg[] = [],
    right: BezierSeg[] = [];
  let remaining = length(parts) * fraction;
  for (const seg of parts) {
    if (remaining <= 1e-6) right.push(seg);
    else if (remaining >= seg.length - 1e-6) left.push(seg);
    else {
      const [a, b] = splitSeg(seg, tAtLength(seg, seg.lut, remaining));
      left.push(a);
      right.push(b);
    }
    remaining -= seg.length;
  }
  if (!left.length || !right.length) return;
  return [serializeSegments(left, 0), serializeSegments(right, 0)];
}

export function connection(first: string, second: string) {
  const a = parseSvgPath(first),
    b = parseSvgPath(second);
  if (
    !a.length ||
    !b.length ||
    a.some((v) => v.subpath !== a[0].subpath) ||
    b.some((v) => v.subpath !== b[0].subpath)
  )
    return;
  const start = a.at(-1)!.p.at(-1)!,
    end = b[0].p[0];
  const gap = Math.hypot(end[0] - start[0], end[1] - start[1]);
  const bridge: BezierSeg = { kind: "L", p: [start, end] };
  const lenA = length(a),
    lenB = length(b),
    total = lenA + gap + lenB;
  return {
    gap,
    bridge: serializeSegments([bridge]),
    path: serializeSegments([...a, ...(gap ? [bridge] : []), ...b], 0),
    a: lenA / total,
    b: (lenA + gap) / total,
  };
}

// Translate the two handles at each local knot together. This retains
// the incoming and outgoing tangents, including at intentional corners.
function cubic(seg: BezierSeg): XY[] {
  const p = seg.p;
  if (p.length === 4) return p;
  const blend = (a: XY, b: XY): XY => [
    (a[0] + 2 * b[0]) / 3,
    (a[1] + 2 * b[1]) / 3,
  ];
  if (p.length === 3) return [p[0], blend(p[0], p[1]), blend(p[2], p[1]), p[2]];
  return [p[0], blend(p[1], p[0]), blend(p[0], p[1]), p[1]];
}
export function localEdit(d: string, center: number, dx: number, dy: number) {
  const segs = parseSvgPath(d),
    total = length(segs);
  const radius = Math.min(0.5, 34 / Math.max(total, 1));
  const start = segs[0].p[0],
    end = segs.at(-1)!.p.at(-1)!;
  const loop = Math.hypot(start[0] - end[0], start[1] - end[1]) < 0.01;
  const centers = loop ? [center - 1, center, center + 1] : [center];
  const stops = centers
    .flatMap((f) => [f - radius, f, f + radius])
    .filter((f) => f > 0 && f < 1)
    .sort((a, b) => a - b);
  const weight = (u: number) =>
    Math.max(0, 1 - Math.min(...centers.map((c) => Math.abs(u - c))) / radius);
  const out: BezierSeg[] = [];
  const spans: {
    from: number;
    to: number;
    offset: number;
    before: BezierSeg;
    after: BezierSeg;
    beforeLut: number[];
    afterLut: number[];
  }[] = [];
  let pos = 0,
    newLength = 0;
  for (const seg of segs) {
    const next = pos + seg.length;
    const cuts = [
      pos,
      ...stops
        .map((v) => v * total)
        .filter((v) => v > pos + 1e-5 && v < next - 1e-5),
      next,
    ];
    for (let j = 1; j < cuts.length; j++) {
      const from = cuts[j - 1],
        to = cuts[j];
      if (to - from < 1e-7) continue;
      const before =
        cuts.length === 2
          ? seg
          : subdivideSeg(
              seg,
              tAtLength(seg, seg.lut, from - pos),
              tAtLength(seg, seg.lut, to - pos),
            );
      const w0 = weight(from / total),
        w1 = weight(to / total);
      let after: BezierSeg = before;
      if (Math.max(w0, w1) > 1e-7) {
        const [a, b, c, p] = cubic(before);
        const shift = ([x, y]: XY, w: number): XY => [x + w * dx, y + w * dy];
        after = {
          kind: "C",
          p: [shift(a, w0), shift(b, w0), shift(c, w1), shift(p, w1)],
        };
      }
      const beforeLut = before === seg ? seg.lut : buildSegLut(before);
      const afterLut = before === after ? beforeLut : buildSegLut(after);
      spans.push({
        from,
        to,
        offset: newLength,
        before,
        after,
        beforeLut,
        afterLut,
      });
      out.push(after);
      newLength += afterLut.at(-1)!;
    }
    pos = next;
  }
  // Carry cues through the same curve parameters when local length changes.
  const locate = (v: number) => {
    const span = spans.find((p) => v * total <= p.to) ?? spans.at(-1)!;
    const t = tAtLength(span.before, span.beforeLut, v * total - span.from);
    return { span, t };
  };
  const map = (v: number) => {
    if (v <= 0 || v >= 1) return v;
    const { span, t } = locate(v);
    return (span.offset + lengthAtT(span.after, span.afterLut, t)) / newLength;
  };
  const point = (v: number) => {
    const { span, t } = locate(v);
    return evalSeg(span.after, t);
  };
  return { path: serializeSegments(out, 0), map, point };
}
