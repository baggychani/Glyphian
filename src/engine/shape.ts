import type { XY, Outline, Region } from "./model";
import { samplePathPoints } from "./bezier.ts";
export const dist = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export function pathSamples(d: string, spacing = 3, limit = 1600): XY[] {
  return samplePathPoints(d, spacing, limit);
}
export function curve(points: XY[]) {
  const fmt = (p: XY) => p.map((n) => Math.round(n * 100) / 100).join(" ");
  let d = "M " + fmt(points[0]);
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i],
      [u, v] = points[i + 1];
    d += " Q " + fmt(points[i]) + " " + fmt([(x + u) / 2, (y + v) / 2]);
  }
  return d + " L " + fmt(points.at(-1)!);
}
const W = 500,
  H = 400,
  N = W * H;
const offsets = [-W, 1 - W, 1, 1 + W, W, W - 1, -1, -1 - W];
const coord = (i: number): XY => [(i % W) + 0.5, Math.floor(i / W) + 0.5];
function bitmap(d: string) {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.fill(new Path2D(d));
  const data = ctx.getImageData(0, 0, W, H).data;
  return Uint8Array.from({ length: N }, (_, i) => +(data[4 * i + 3] > 40));
}
// Two alternating topology-preserving thinning passes. Keep an addressable
// graph for route matching and for characters with no authored reference.
export function skeleton(outline: Outline) {
  const mask = bitmap(outline.d),
    thin = mask.slice();
  const active: number[] = [];
  thin.forEach((v, i) => {
    if (v) active.push(i);
  });
  const remove: number[] = [];
  for (let round = 0; round < 96; round++) {
    let changed = false;
    for (let pass = 0; pass < 2; pass++) {
      remove.length = 0;
      for (const i of active) {
        if (!thin[i]) continue;
        let last = thin[i - W - 1],
          degree = 0,
          arcs = 0;
        for (const off of offsets) {
          const v = thin[i + off];
          degree += v;
          if (!last && v) arcs++;
          last = v;
        }
        if (degree < 2 || degree > 6 || arcs !== 1) continue;
        const n = thin[i - W],
          e = thin[i + 1],
          s = thin[i + W],
          w = thin[i - 1];
        if (pass ? n * w * (s + e) : s * e * (n + w)) continue;
        remove.push(i);
      }
      for (const i of remove) thin[i] = 0;
      changed ||= remove.length > 0;
    }
    if (!changed) break;
  }
  const ids = active.filter((i) => thin[i]);
  if (!ids.length) throw Error("글꼴 골격을 읽을 수 없습니다.");
  const neighbors = (i: number) =>
    offsets
      .filter(
        (off, k) =>
          thin[i + off] &&
          (!(k % 2) ||
            (!thin[i + offsets[k - 1]] && !thin[i + offsets[(k + 1) % 8]])),
      )
      .map((o) => i + o);
  return { mask, ids, neighbors, points: ids.map(coord) };
}
export type Graph = ReturnType<typeof skeleton>;
export function autoPaths(graph: Graph) {
  const visited = new Set<number>(),
    out: string[] = [];
  const edge = (a: number, b: number) => Math.min(a, b) * N + Math.max(a, b);
  const unvisited = (p: number) =>
    graph.neighbors(p).filter((q) => !visited.has(edge(p, q)));
  const ids = graph.ids
    .slice()
    .sort(
      (a, b) =>
        +(graph.neighbors(a).length !== 1) -
          +(graph.neighbors(b).length !== 1) || a - b,
    );
  for (const start of ids) {
    while (unvisited(start).length) {
      const route = [start];
      let p = start;
      while (true) {
        const adj = unvisited(p);
        if (!adj.length) break;
        const [x, y] = coord(p),
          [a, b] = coord(route[Math.max(route.length - 6, 0)]);
        const score = (q: number) => {
          const [u, v] = coord(q);
          return (
            ((x - a) * (u - x) + (y - b) * (v - y)) / Math.hypot(u - x, v - y)
          );
        };
        const next = adj.sort((i, j) => score(j) - score(i))[0];
        visited.add(edge(p, next));
        route.push(next);
        p = next;
      }
      if (route.length >= 5 || (!out.length && route.length > 1))
        out.push(
          curve(
            route
              .filter((_, i) => i % 4 === 0 || i === route.length - 1)
              .map(coord),
          ),
        );
      if (out.length >= 128) return out;
    }
  }
  if (!out.length) {
    const [x, y] = graph.points[0];
    out.push("M " + x + " " + y + " L " + (x + 0.1) + " " + y);
  }
  return out;
}
function smooth(p: XY[]): XY[] {
  return p.map((v, i) => {
    const q = p.slice(Math.max(0, i - 2), i + 3);
    return i === 0 || i === p.length - 1
      ? v
      : [
          q.reduce((n, a) => n + a[0], 0) / q.length,
          q.reduce((n, a) => n + a[1], 0) / q.length,
        ];
  });
}
// Match the complete ordered gesture. Adjacent assignments are coupled,
// so a nearby crossing cannot independently redirect one sampled point.
export function fit(
  paths: string[],
  g: Graph,
  strength = 1,
  normalize = true,
  ends?: number[][],
) {
  const curves = paths.map((d) => pathSamples(d, 3));
  const box = (p: XY[]) => {
    let x = Infinity,
      y = Infinity,
      u = -Infinity,
      v = -Infinity;
    for (const [a, b] of p) {
      x = Math.min(x, a);
      y = Math.min(y, b);
      u = Math.max(u, a);
      v = Math.max(v, b);
    }
    return [x, y, u - x, v - y];
  };
  const [x, y, w, h] = box(curves.flat()),
    [a, b, r, t] = box(g.points);
  const sx = normalize && w > 12 ? r / w : 1,
    sy = normalize && h > 12 ? t / h : 1;
  const grid = new Map<number, XY[]>();
  const key = (x: number, y: number) =>
    Math.floor(x / 16) + 100 * Math.floor(y / 16);
  for (const pt of g.points) {
    const k = key(...pt);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k)!.push(pt);
  }
  return curves.map((line, stroke) => {
    const pts = line.map(([u, v]): XY => [
      sx === 1 && !normalize ? u : a + r / 2 + (u - x - w / 2) * sx,
      sy === 1 && !normalize ? v : b + t / 2 + (v - y - h / 2) * sy,
    ]);
    const rows: { p: XY; cost: number; prev: number }[][] = [];
    pts.forEach((pt, i) => {
      const options: XY[] = [];
      const k = key(...pt);
      for (let j = -2; j <= 2; j++)
        for (let l = -2; l <= 2; l++)
          options.push(...(grid.get(k + j * 100 + l) ?? []));
      const cand = options.length ? options : [...g.points];
      const best = cand
        .map((p) => ({ p, d: (pt[0] - p[0]) ** 2 + (pt[1] - p[1]) ** 2 }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 30);
      const prev = rows[i - 1];
      rows.push(
        best.map(({ p, d }) => {
          let cost = Infinity,
            index = 0;
          if (!i) return { p, cost: d, prev: 0 };
          const dx = pt[0] - pts[i - 1][0],
            dy = pt[1] - pts[i - 1][1];
          prev.forEach((q, j) => {
            const tx = p[0] - q.p[0],
              ty = p[1] - q.p[1];
            const jump = tx * tx + ty * ty;
            const gap =
              jump > 36 &&
              !g.mask[
                Math.floor(q.p[1] + ty / 2) * W + Math.floor(q.p[0] + tx / 2)
              ];
            const val =
              q.cost +
              6 * ((tx - dx) ** 2 + (ty - dy) ** 2) +
              (gap ? 50000 : 0) +
              Math.max(0, jump - 49) * 45;
            if (val < cost) {
              cost = val;
              index = j;
            }
          });
          return { p, cost: cost + d, prev: index };
        }),
      );
    });
    let j = rows
      .at(-1)!
      .reduce((idx, v, i, row) => (row[idx].cost <= v.cost ? idx : i), 0);
    const assigned: XY[] = [];
    for (let i = rows.length - 1; i >= 0; i--) {
      const node = rows[i][j];
      const mix = normalize
        ? strength
        : strength * Math.max(0, 1 - dist(pts[i], node.p) / 55);
      assigned[i] = [
        pts[i][0] + (node.p[0] - pts[i][0]) * mix,
        pts[i][1] + (node.p[1] - pts[i][1]) * mix,
      ];
      j = node.prev;
    }
    // If the written loop is open in the typeface, two nearest branches
    // may be separated by white space. Drop the detour across that gap
    // when the route immediately returns to the same tip.
    const gaps: number[] = [];
    for (let i = 1; i < assigned.length; i++) {
      const p = assigned[i - 1],
        q = assigned[i];
      if (dist(p, q) < 9) continue;
      for (let k = 1; k < 10; k++) {
        if (
          !g.mask[
            Math.floor(p[1] + ((q[1] - p[1]) * k) / 10) * W +
              Math.floor(p[0] + ((q[0] - p[0]) * k) / 10)
          ]
        ) {
          gaps.push(i);
          break;
        }
      }
    }
    for (let j = 1; j < gaps.length; j++) {
      const start = gaps[j - 1],
        end = gaps[j],
        p = assigned[start - 1],
        q = assigned[end];
      if (end - start > 36 || dist(p, q) > 18) continue;
      const tip = g.ids
        .filter((i) => g.neighbors(i).length === 1)
        .map(coord)
        .find((v) => dist(v, p) < 15 && dist(v, q) < 15);
      if (!tip) continue;
      for (let i = start; i < end; i++) assigned[i] = tip;
      j++;
    }
    const adjusted = smooth(assigned);
    if (ends?.[stroke]) {
      // Carry the original frame positions through nonuniform deformation.
      const d = [0];
      for (let i = 1; i < adjusted.length; i++)
        d.push(d[i - 1] + dist(adjusted[i - 1], adjusted[i]));
      if (d.at(-1)! > 0) {
        const mapped = ends[stroke].map((u) => {
          const k = (adjusted.length - 1) * u,
            i = Math.floor(k);
          return (d[i] + (d[Math.ceil(k)] - d[i]) * (k - i)) / d.at(-1)!;
        });
        if (mapped.every((v, i) => v - (mapped[i - 1] ?? 0) > 0.004))
          ends[stroke] = mapped;
      }
    }
    return curve(adjusted);
  });
}
// Grow stroke ownership inside the outline. Each cell stores the stroke
// index and its normalized ink distance, independent of the motion clock.
export function partition(g: Graph, paths: XY[][]) {
  const map = new Uint32Array(N),
    queue = new Int32Array(N),
    errors = new Float32Array(N).fill(Infinity);
  let end = 0;
  const seed = (idx: number, value: number, d: number) => {
    if (!g.mask[idx] || errors[idx] <= d) return;
    if (!map[idx]) queue[end++] = idx;
    errors[idx] = d;
    map[idx] = value;
  };
  // Project each cell onto a continuous segment, not an isolated sample.
  // At crossings an earlier pass keeps its central ink band. Remaining
  // cells belong to the closest approach, including the terminal caps.
  paths.forEach((line, s) => {
    for (let i = 1; i < line.length; i++) {
      const p = line[i - 1],
        q = line[i],
        dx = q[0] - p[0],
        dy = q[1] - p[1],
        den = dx * dx + dy * dy || 1;
      const x0 = Math.max(0, Math.floor(Math.min(p[0], q[0]) - 24)),
        x1 = Math.min(W - 1, Math.ceil(Math.max(p[0], q[0]) + 24));
      const y0 = Math.max(0, Math.floor(Math.min(p[1], q[1]) - 24)),
        y1 = Math.min(H - 1, Math.ceil(Math.max(p[1], q[1]) + 24));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const idx = y * W + x;
          if (!g.mask[idx]) continue;
          const ax = x + 0.5 - p[0],
            ay = y + 0.5 - p[1],
            f = Math.max(0, Math.min(1, (ax * dx + ay * dy) / den));
          const d = (ax - f * dx) ** 2 + (ay - f * dy) ** 2;
          if (d > 576 || d >= errors[idx]) continue;
          const v =
            ((s + 1) << 16) |
            Math.round((65535 * (i - 1 + f)) / (line.length - 1));
          if (
            errors[idx] <= 36 &&
            (map[idx] >>> 16 !== s + 1 ||
              v - map[idx] > Math.max(1300, (65535 * 9) / line.length))
          )
            continue;
          seed(idx, v, d);
        }
    }
  });
  let covered = 0;
  for (const p of g.points) {
    let score = Infinity,
      value = 0;
    paths.forEach((line, s) =>
      line.forEach(([x, y], i) => {
        const d = (x - p[0]) ** 2 + (y - p[1]) ** 2;
        if (d < score) {
          score = d;
          value = ((s + 1) << 16) | Math.round((65535 * i) / (line.length - 1));
        }
      }),
    );
    if (score < 225) covered++;
    if (score > 576)
      seed(Math.floor(p[1]) * W + Math.floor(p[0]), value, score);
  }
  for (let i = 0; i < end; i++) {
    const idx = queue[i];
    for (const off of offsets) {
      const j = idx + off;
      if (!g.mask[j] || map[j]) continue;
      map[j] = map[idx];
      queue[end++] = j;
    }
  }
  // Small isolated dots can collapse to zero skeleton pixels.
  for (let i = 0; i < N; i++)
    if (g.mask[i] && !map[i]) {
      let best = Infinity;
      for (const j of g.ids) {
        const d = dist(coord(i), coord(j));
        if (d < best) {
          best = d;
          map[i] = map[j];
        }
      }
    }
  const runs: number[][] = [];
  for (let i = 0; i < N;) {
    if (!map[i]) {
      i++;
      continue;
    }
    const start = i,
      value = map[i];
    while (map[i] === value) i++;
    runs.push([start, i - start, value]);
  }
  return {
    map,
    regions: { width: W, height: H, runs } satisfies Region,
    coverage: covered / g.points.length,
  };
}
export function unpack(region: Region) {
  const map = new Uint32Array(N);
  for (const [a, len, value] of region.runs) map.fill(value, a, a + len);
  return map;
}
