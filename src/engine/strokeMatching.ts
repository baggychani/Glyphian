import type {
  MatchedRoute,
  MatchQuality,
  RouteSegment,
  UserStroke,
  XY,
} from "./model";
import type { Point, Recording } from "./ink";
import { evalSeg, routeToSvgPath, samplePathPoints } from "./bezier.ts";
import {
  buildBaseGraph,
  edgeSliceToRouteSegments,
  geodesicDistance,
  routeSegmentLength,
  shortestEdgeChain,
  type BaseGraph,
  type GraphState,
} from "./route.ts";
import { teachingSteps } from "./selection.ts";

export type MatchResult = {
  paths: string[];
  phaseEnds: number[][];
  joinAfter: number[];
  route: MatchedRoute;
};

type Transform = {
  regPenalty: number;
  apply: (x: number, y: number) => XY;
};

type ResampledPoint = {
  x: number;
  y: number;
  tx: number;
  ty: number;
  curvature: number;
  stepLen: number;
  time: number;
};

type PreparedStroke = {
  rawStrokeIndex: number;
  isDot: boolean;
  dotPt: XY;
  points: ResampledPoint[];
  startTime: number;
  endTime: number;
};

type EdgeSpan = {
  edgeId: number;
  dir: 1 | -1;
  fromU: number;
  toU: number;
  disconnectedBefore: boolean;
  startTime: number;
  endTime: number;
  samples: { time: number; u: number }[];
};

const dist = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));

function userBBox(recording: Recording): [number, number, number, number] {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const stroke of recording) {
    for (const [x, y] of stroke) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (!Number.isFinite(minX)) return [0, 0, 1, 1];
  return [minX, minY, Math.max(0, maxX - minX), Math.max(0, maxY - minY)];
}

function buildTransformHypotheses(
  graph: BaseGraph,
  recording: Recording,
): Transform[] {
  const [bx, by, bw, bh] = graph.bbox;
  const [ux, uy, uw, uh] = userBBox(recording);
  const bcx = bx + bw / 2,
    bcy = by + bh / 2;
  const ucx = ux + uw / 2,
    ucy = uy + uh / 2;

  const hyps: Transform[] = [
    {
      regPenalty: 0,
      apply: (x, y) => [x, y],
    },
  ];

  // Isotropic scale + translation (preserves exact aspect ratio)
  const uMax = Math.max(uw, uh);
  const bMax = Math.max(bw, bh);
  if (uMax > 8 && bMax > 8) {
    let s: number;
    if (uw > 14 && uh > 14 && bw > 14 && bh > 14) {
      s = Math.min(bw / uw, bh / uh);
    } else {
      s = bMax / uMax;
    }
    s = clamp(s, 0.35, 3.0);
    const shift = Math.hypot(bcx - ucx, bcy - ucy);
    if (shift > 6 || Math.abs(s - 1) > 0.06) {
      hyps.push({
        regPenalty: 0.08,
        apply: (x, y) => [bcx + (x - ucx) * s, bcy + (y - ucy) * s],
      });
    }
  }

  // Bounded anisotropic alignment (mild ratio correction for hand proportions)
  if (uw >= 18 && uh >= 18 && bw >= 18 && bh >= 18) {
    let sx = clamp(bw / uw, 0.35, 3.0);
    let sy = clamp(bh / uh, 0.35, 3.0);
    const ratio = sx / sy;
    if (ratio > 1.45) {
      const m = Math.sqrt(sx * sy);
      sx = m * Math.sqrt(1.45);
      sy = m / Math.sqrt(1.45);
    } else if (ratio < 1 / 1.45) {
      const m = Math.sqrt(sx * sy);
      sy = m * Math.sqrt(1.45);
      sx = m / Math.sqrt(1.45);
    }
    if (Math.abs(sx - sy) > 0.06) {
      hyps.push({
        regPenalty: 0.16,
        apply: (x, y) => [bcx + (x - ucx) * sx, bcy + (y - ucy) * sy],
      });
    }
  }

  return hyps;
}

function prepareStroke(
  raw: Point[],
  rawStrokeIndex: number,
  tf: Transform,
): PreparedStroke | null {
  if (!raw.length) return null;
  const startTime = raw[0][2];
  const endTime = raw[raw.length - 1][2];

  // Transform and filter sub-pixel noise
  const pts: { x: number; y: number; t: number }[] = [];
  for (const [rx, ry, t] of raw) {
    const [x, y] = tf.apply(rx, ry);
    if (
      !pts.length ||
      Math.hypot(x - pts[pts.length - 1].x, y - pts[pts.length - 1].y) >= 0.8
    ) {
      pts.push({ x, y, t });
    }
  }
  if (!pts.length) return null;

  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(
      cum[i - 1] +
        Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y),
    );
  }
  const total = cum[cum.length - 1];
  if (total < 8) {
    return {
      rawStrokeIndex,
      isDot: true,
      dotPt: [pts[0].x, pts[0].y],
      points: [],
      startTime,
      endTime,
    };
  }

  // Uniform arc-length resampling (~6 units)
  const count = clamp(Math.ceil(total / 6), 3, 260);
  const resampled: { x: number; y: number; t: number }[] = [];
  let k = 0;
  for (let i = 0; i <= count; i++) {
    const target = (total * i) / count;
    while (k < pts.length - 2 && cum[k + 1] < target) k++;
    const segLen = cum[k + 1] - cum[k];
    const f = segLen > 1e-6 ? clamp((target - cum[k]) / segLen, 0, 1) : 0;
    resampled.push({
      x: pts[k].x + (pts[k + 1].x - pts[k].x) * f,
      y: pts[k].y + (pts[k + 1].y - pts[k].y) * f,
      t: pts[k].t + (pts[k + 1].t - pts[k].t) * f,
    });
  }

  // Light smoothing for tangent/curvature estimation (keeps endpoints anchored)
  const smooth: XY[] = resampled.map((p, i) => {
    if (i === 0 || i === resampled.length - 1) return [p.x, p.y];
    const lo = Math.max(0, i - 1),
      hi = Math.min(resampled.length - 1, i + 1);
    let sx = 0,
      sy = 0,
      w = 0;
    for (let j = lo; j <= hi; j++) {
      const wt = j === i ? 2 : 1;
      sx += resampled[j].x * wt;
      sy += resampled[j].y * wt;
      w += wt;
    }
    return [sx / w, sy / w];
  });

  const tangents: XY[] = smooth.map((_, i) => {
    const a = smooth[Math.max(0, i - 2)];
    const b = smooth[Math.min(smooth.length - 1, i + 2)];
    let dx = b[0] - a[0],
      dy = b[1] - a[1];
    let len = Math.hypot(dx, dy);
    if (len < 1e-5) {
      const a1 = smooth[Math.max(0, i - 1)];
      const b1 = smooth[Math.min(smooth.length - 1, i + 1)];
      dx = b1[0] - a1[0];
      dy = b1[1] - a1[1];
      len = Math.hypot(dx, dy) || 1;
    }
    return [dx / len, dy / len];
  });

  const points: ResampledPoint[] = resampled.map((p, i) => {
    const stepLen =
      i === 0
        ? 0
        : Math.hypot(p.x - resampled[i - 1].x, p.y - resampled[i - 1].y);
    const tPrev = tangents[Math.max(0, i - 1)];
    const tNext = tangents[Math.min(tangents.length - 1, i + 1)];
    const cross = tPrev[0] * tNext[1] - tPrev[1] * tNext[0];
    const dot = clamp(tPrev[0] * tNext[0] + tPrev[1] * tNext[1], -1, 1);
    const dAngle = Math.atan2(cross, dot);
    const arcStep = Math.max(2, stepLen * 2);
    const curvature = clamp(dAngle / arcStep, -0.25, 0.25);
    return {
      x: p.x,
      y: p.y,
      tx: tangents[i][0],
      ty: tangents[i][1],
      curvature,
      stepLen,
      time: p.t,
    };
  });

  return {
    rawStrokeIndex,
    isDot: false,
    dotPt: [pts[0].x, pts[0].y],
    points,
    startTime,
    endTime,
  };
}

type StrokeViterbiOut = {
  spans: EdgeSpan[];
  totalCost: number;
  avgEmit: number;
  pointCount: number;
  confidence: number;
};

const BINS = 24;

function runViterbiStroke(
  graph: BaseGraph,
  stroke: PreparedStroke,
  visitedBins: Map<number, Uint8Array>,
): StrokeViterbiOut {
  if (stroke.isDot) {
    let bestEdge = 0,
      bestScore = Infinity;
    for (const e of graph.edges) {
      const mid = e.samples[Math.floor(e.samples.length / 2)];
      const d = dist(stroke.dotPt, mid);
      const bins = visitedBins.get(e.canonicalId)!;
      const already = bins[Math.floor(BINS / 2)] ? 15 : 0;
      const lenPenalty = e.length > 25 ? 45 : 0;
      const score = d + lenPenalty + already;
      if (score < bestScore) {
        bestScore = score;
        bestEdge = e.id;
      }
    }
    const e = graph.edges[bestEdge];
    const span: EdgeSpan = {
      edgeId: e.id,
      dir: 1,
      fromU: 0,
      toU: 1,
      disconnectedBefore: false,
      startTime: stroke.startTime,
      endTime: stroke.endTime,
      samples: [
        { time: stroke.startTime, u: 0 },
        { time: stroke.endTime, u: 1 },
      ],
    };
    const emit = Math.min(bestScore / 24, 6);
    return {
      spans: [span],
      totalCost: emit,
      avgEmit: emit,
      pointCount: 1,
      confidence: Math.exp(-emit / 3.5),
    };
  }

  const pts = stroke.points;
  const N = pts.length;
  const allStates = graph.states;
  const CAND_K = Math.min(allStates.length, 64);

  const candIds: number[][] = new Array(N);
  const dp: Float64Array[] = new Array(N);
  const back: Int32Array[] = new Array(N);
  const emitStore: Float64Array[] = new Array(N);

  const scored = new Float64Array(allStates.length);
  const order = Array.from({ length: allStates.length }, (_, i) => i);

  for (let i = 0; i < N; i++) {
    const p = pts[i];
    for (let s = 0; s < allStates.length; s++) {
      const q = allStates[s];
      const dx = p.x - q.x,
        dy = p.y - q.y;
      scored[s] = dx * dx + dy * dy;
    }

    let cands: number[];
    if (allStates.length <= CAND_K) {
      cands = order;
    } else {
      cands = order
        .slice()
        .sort((a, b) => scored[a] - scored[b])
        .slice(0, CAND_K);
    }
    candIds[i] = cands;
    const curDp = new Float64Array(cands.length).fill(Infinity);
    const curBack = new Int32Array(cands.length).fill(-1);
    const curEmit = new Float64Array(cands.length);

    for (let c = 0; c < cands.length; c++) {
      const q = allStates[cands[c]];
      const d2 = scored[q.id];
      const posCost = Math.min(d2, 115 * 115) / (2 * 24 * 24);
      const dot = p.tx * q.tx + p.ty * q.ty;
      const tanCost = 3.2 * (1 - dot);
      const curvCost = 0.25 * Math.min(2.5, Math.abs(p.curvature - q.curvature) * 22);
      const bin = Math.min(BINS - 1, Math.floor(q.canonicalU * BINS));
      const revisitCost = visitedBins.get(q.canonicalId)![bin] ? 1.35 : 0;
      const emit = posCost + tanCost + curvCost + revisitCost;
      curEmit[c] = emit;

      if (i === 0) {
        curDp[c] = emit;
        continue;
      }

      const prevCands = candIds[i - 1];
      const prevDp = dp[i - 1];
      const stepLen = p.stepLen;
      const maxReach = Math.max(44, stepLen * 4.2);
      const prevPt = pts[i - 1];
      const userTurnDot = prevPt.tx * p.tx + prevPt.ty * p.ty;

      let bestVal = Infinity;
      let bestPrev = 0;

      for (let pc = 0; pc < prevCands.length; pc++) {
        const baseCost = prevDp[pc];
        if (baseCost >= bestVal) continue;
        const pq = allStates[prevCands[pc]];
        const dg = geodesicDistance(graph, pq, q);
        let trans: number;

        if (dg <= maxReach) {
          trans = 0.16 * Math.abs(dg - stepLen);
          if (pq.id === q.id && stepLen > 2) trans += 0.45;
          if (pq.edgeId !== q.edgeId) {
            const graphTurnDot = pq.tx * q.tx + pq.ty * q.ty;
            trans += 1.35 * Math.abs(graphTurnDot - userTurnDot);
            // Mild tie-breaker favoring natural continuation along the same base path
            const pe = graph.edges[pq.edgeId],
              ce = graph.edges[q.edgeId];
            if (
              pe.pathId === ce.pathId &&
              pq.dir === q.dir &&
              q.edgeId === pq.edgeId + pq.dir
            ) {
              trans -= 0.35;
            }
          }
        } else if (
          pq.edgeId === q.edgeId &&
          pq.dir !== q.dir &&
          Math.hypot(pq.x - q.x, pq.y - q.y) <= 22 &&
          userTurnDot < 0.05
        ) {
          // Sharp U-turn / retrace reversal on the same edge
          trans = 3.2 + 0.15 * Math.hypot(pq.x - q.x, pq.y - q.y);
        } else {
          // Disconnected subpath jump (bridging two separate base paths in one pen stroke)
          trans = 16.0 + 0.28 * Math.hypot(pq.x - q.x, pq.y - q.y);
        }

        const total = baseCost + trans;
        if (total < bestVal) {
          bestVal = total;
          bestPrev = pc;
        }
      }

      curDp[c] = bestVal + emit;
      curBack[c] = bestPrev;
    }

    dp[i] = curDp;
    back[i] = curBack;
    emitStore[i] = curEmit;
  }

  // Backtrack best state sequence
  const lastDp = dp[N - 1];
  let bestIdx = 0;
  for (let c = 1; c < lastDp.length; c++) {
    if (lastDp[c] < lastDp[bestIdx]) bestIdx = c;
  }
  const totalCost = lastDp[bestIdx];

  const seq: GraphState[] = new Array(N);
  let emitSum = 0;
  let cur = bestIdx;
  for (let i = N - 1; i >= 0; i--) {
    seq[i] = allStates[candIds[i][cur]];
    emitSum += emitStore[i][cur];
    cur = back[i][cur];
  }

  // Convert state sequence into clean monotonic EdgeSpans
  const spans: EdgeSpan[] = [];
  let active: EdgeSpan | null = null;
  let activeMaxArcS = 0;

  const openSpan = (
    edgeId: number,
    dir: 1 | -1,
    fromU: number,
    toU: number,
    time: number,
    disconnectedBefore: boolean,
  ): EdgeSpan => {
    const e = graph.edges[edgeId];
    const s: EdgeSpan = {
      edgeId,
      dir,
      fromU,
      toU,
      disconnectedBefore,
      startTime: time,
      endTime: time,
      samples: [{ time, u: toU }],
    };
    activeMaxArcS = dir === 1 ? toU * e.length : (1 - toU) * e.length;
    spans.push(s);
    return s;
  };

  for (let i = 0; i < N; i++) {
    const q = seq[i];
    const p = pts[i];
    const e = graph.edges[q.edgeId];

    if (!active) {
      active = openSpan(q.edgeId, q.dir, q.u, q.u, p.time, false);
      continue;
    }

    if (active.edgeId === q.edgeId && active.dir === q.dir) {
      if (q.arcS >= activeMaxArcS - 1e-6) {
        active.toU = q.u;
        activeMaxArcS = q.arcS;
        active.endTime = p.time;
        active.samples.push({ time: p.time, u: q.u });
      } else if (activeMaxArcS - q.arcS <= 14) {
        // Minor jitter: hold monotonic tip
        active.endTime = p.time;
        active.samples.push({ time: p.time, u: active.toU });
      } else {
        // Wrapped around a closed loop edge back past start
        const exitU = active.dir === 1 ? 1 : 0;
        const entryU = q.dir === 1 ? 0 : 1;
        active.toU = exitU;
        active.endTime = p.time;
        active.samples.push({ time: p.time, u: exitU });
        active = openSpan(q.edgeId, q.dir, entryU, q.u, p.time, false);
      }
      continue;
    }

    const prevEdge = graph.edges[active.edgeId];
    const prevQ = seq[i - 1];
    const vOut = active.dir === 1 ? prevEdge.endNode : prevEdge.startNode;
    const vIn = q.dir === 1 ? e.startNode : e.endNode;
    const via = graph.nodeDist[vOut][vIn];
    const maxVia = Math.max(48, p.stepLen * 4.5);

    if (via <= maxVia) {
      // Clean graph transition through junction(s)
      const exitU = active.dir === 1 ? 1 : 0;
      active.toU = exitU;
      active.endTime = p.time;
      active.samples.push({ time: p.time, u: exitU });

      if (vOut !== vIn) {
        const chain = shortestEdgeChain(
          graph,
          vOut,
          vIn,
          prevEdge.pathId,
          active.dir,
        );
        if (chain) {
          for (const step of chain) {
            const sEntry = step.dir === 1 ? 0 : 1;
            const sExit = step.dir === 1 ? 1 : 0;
            const midSpan = openSpan(
              step.edgeId,
              step.dir,
              sEntry,
              sExit,
              p.time,
              false,
            );
            midSpan.samples.push({ time: p.time, u: sExit });
          }
        }
      }

      const entryU = q.dir === 1 ? 0 : 1;
      active = openSpan(q.edgeId, q.dir, entryU, q.u, p.time, false);
    } else if (
      active.edgeId === q.edgeId &&
      active.dir !== q.dir &&
      Math.hypot(prevQ.x - q.x, prevQ.y - q.y) <= 22
    ) {
      // Cusp reversal on the same edge
      active = openSpan(q.edgeId, q.dir, active.toU, q.u, p.time, false);
    } else {
      // Disconnected jump between separate paths
      active = openSpan(q.edgeId, q.dir, q.u, q.u, p.time, true);
    }
  }

  // Filter degenerate zero-length spans (unless dot edge)
  const cleaned = spans.filter((sp) => {
    const len = Math.abs(sp.toU - sp.fromU) * graph.edges[sp.edgeId].length;
    return len >= 3.5 || graph.edges[sp.edgeId].length < 10;
  });

    // Snap outer start & end of the stroke to nearby edge endpoints / junctions
  if (cleaned.length) {
    const first = cleaned[0];
    const eFirst = graph.edges[first.edgeId];
    const entryU = first.dir === 1 ? 0 : 1;
    const dStart = Math.abs(first.fromU - entryU) * eFirst.length;
    if (dStart <= Math.min(22, eFirst.length * 0.4)) {
      first.fromU = entryU;
    }

    const last = cleaned[cleaned.length - 1];
    const eLast = graph.edges[last.edgeId];
    const exitU = last.dir === 1 ? 1 : 0;
    const dEnd = Math.abs(last.toU - exitU) * eLast.length;
    if (dEnd <= Math.min(22, eLast.length * 0.4)) {
      last.toU = exitU;
    }
  }

  const avgEmit = emitSum / Math.max(1, N);
  return {
    spans: cleaned,
    totalCost,
    avgEmit,
    pointCount: N,
    confidence: clamp(Math.exp(-avgEmit / 3.5), 0, 1),
  };
}

function markVisited(
  graph: BaseGraph,
  spans: EdgeSpan[],
  visitedBins: Map<number, Uint8Array>,
): number {
  let revisited = 0;
  for (const sp of spans) {
    const e = graph.edges[sp.edgeId];
    const bins = visitedBins.get(e.canonicalId)!;
    const uA = e.canonicalFlipped ? 1 - sp.fromU : sp.fromU;
    const uB = e.canonicalFlipped ? 1 - sp.toU : sp.toU;
    const lo = Math.max(0, Math.min(BINS - 1, Math.floor(Math.min(uA, uB) * BINS)));
    const hi = Math.max(0, Math.min(BINS - 1, Math.floor(Math.max(uA, uB) * BINS)));
    let alreadyCount = 0;
    for (let b = lo; b <= hi; b++) {
      if (bins[b]) alreadyCount++;
      bins[b] = 1;
    }
    if (hi >= lo && alreadyCount / (hi - lo + 1) > 0.6) revisited++;
  }
  return revisited;
}

function weldSplitSeams(graph: BaseGraph, strokeSpans: EdgeSpan[][]) {
  for (let i = 0; i < strokeSpans.length; i++) {
    const a = strokeSpans[i];
    if (!a.length) continue;
    const lastA = a[a.length - 1];
    const eA = graph.edges[lastA.edgeId];
    for (let j = 0; j < strokeSpans.length; j++) {
      const b = strokeSpans[j];
      if (!b.length) continue;
      if (i === j && a.length < 2) continue;
      const firstB = b[0];
      if (firstB.edgeId === lastA.edgeId && firstB.dir === lastA.dir) {
        const gapU =
          lastA.dir === 1
            ? firstB.fromU - lastA.toU
            : lastA.toU - firstB.fromU;
        const gapLen = gapU * eA.length;
        if (gapLen > 0 && gapLen <= 45) {
          const mid = (lastA.toU + firstB.fromU) / 2;
          lastA.toU = mid;
          firstB.fromU = mid;
        }
        continue;
      }
      // If stroke A ended near a junction node and stroke B started near the same junction node
      // on an adjacent edge, snap both ends cleanly to the junction node!
      const vOutA = lastA.dir === 1 ? eA.endNode : eA.startNode;
      const eB = graph.edges[firstB.edgeId];
      const vInB = firstB.dir === 1 ? eB.startNode : eB.endNode;
      if (vOutA === vInB) {
        const exitA = lastA.dir === 1 ? 1 : 0;
        const entryB = firstB.dir === 1 ? 0 : 1;
        const remA = Math.abs(exitA - lastA.toU) * eA.length;
        const remB = Math.abs(firstB.fromU - entryB) * eB.length;
        if (remA + remB > 0 && remA + remB <= 45) {
          lastA.toU = exitA;
          firstB.fromU = entryB;
        }
      }
    }
  }
}

type Interval = [number, number];

function mergeIntervals(raw: Interval[], eps = 1e-3): Interval[] {
  if (!raw.length) return [];
  const sorted = raw
    .map(([a, b]): Interval => [Math.min(a, b), Math.max(a, b)])
    .sort((x, y) => x[0] - y[0]);
  const out: Interval[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = out[out.length - 1];
    if (sorted[i][0] <= prev[1] + eps) {
      prev[1] = Math.max(prev[1], sorted[i][1]);
    } else {
      out.push(sorted[i]);
    }
  }
  return out;
}

function mergeRouteSegments(segs: RouteSegment[]): RouteSegment[] {
  const out: RouteSegment[] = [];
  for (const r of segs) {
    if (Math.abs(r.toT - r.fromT) < 1e-5) continue;
    const prev = out[out.length - 1];
    if (
      prev &&
      prev.sourcePathId === r.sourcePathId &&
      prev.sourceSegmentId === r.sourceSegmentId &&
      prev.reversed === r.reversed &&
      Math.abs(prev.toT - r.fromT) < 1e-4
    ) {
      prev.toT = r.toT;
    } else {
      out.push({ ...r });
    }
  }
  return out;
}

function segStartPt(graph: BaseGraph, r: RouteSegment): XY {
  const seg = graph.parsedPaths[r.sourcePathId][r.sourceSegmentId];
  return evalSeg(seg, r.fromT);
}

function segEndPt(graph: BaseGraph, r: RouteSegment): XY {
  const seg = graph.parsedPaths[r.sourcePathId][r.sourceSegmentId];
  return evalSeg(seg, r.toT);
}

/**
 * Splits a list of EdgeSpans into strictly continuous single-M UserStrokes.
 * Because SVG and Canvas 2D reset dash patterns at every `M` subpath, a single
 * animated path must NEVER contain disconnected `M` subpaths (which would draw
 * multiple lines simultaneously).
 */
function spansToContinuousStrokes(
  graph: BaseGraph,
  spans: EdgeSpan[],
  rawStrokeIndex: number | undefined,
  confidence: number,
  autoCompleted: boolean,
): { strokes: UserStroke[]; jumps: number } {
  if (!spans.length) return { strokes: [], jumps: 0 };

  const groups: EdgeSpan[][] = [];
  let current: EdgeSpan[] = [];
  let prevEnd: XY | null = null;
  let jumps = 0;

  for (const sp of spans) {
    const segs = edgeSliceToRouteSegments(
      graph,
      sp.edgeId,
      sp.fromU,
      sp.toU,
      sp.dir,
    );
    if (!segs.length) continue;
    const startPt = segStartPt(graph, segs[0]);
    const endPt = segEndPt(graph, segs[segs.length - 1]);
    const disconnected =
      sp.disconnectedBefore || (prevEnd !== null && dist(prevEnd, startPt) > 8.5);
    if (disconnected && current.length) {
      groups.push(current);
      current = [];
      if (!autoCompleted) jumps++;
    }
    current.push(sp);
    prevEnd = endPt;
  }
  if (current.length) groups.push(current);

  const strokes: UserStroke[] = [];
  for (const grp of groups) {
    const st = spansToUserStroke(
      graph,
      grp,
      rawStrokeIndex,
      confidence,
      autoCompleted,
    );
    if (st) strokes.push(st);
  }
  return { strokes, jumps };
}

function splitStrokeByContinuity(
  graph: BaseGraph,
  st: UserStroke,
): UserStroke[] {
  const chunks: RouteSegment[][] = [];
  let cur: RouteSegment[] = [];
  let prevEnd: XY | null = null;
  for (const r of st.segments) {
    const startPt = segStartPt(graph, r);
    const endPt = segEndPt(graph, r);
    if (prevEnd && dist(prevEnd, startPt) > 8.5 && cur.length) {
      chunks.push(cur);
      cur = [];
    }
    cur.push(r);
    prevEnd = endPt;
  }
  if (cur.length) chunks.push(cur);
  if (chunks.length <= 1) return [st];
  return chunks.map((segments, idx) => {
    const copy: UserStroke = {
      segments,
      startTime: idx === 0 ? st.startTime : st.endTime,
      endTime: st.endTime,
      confidence: st.confidence,
    };
    if (st.rawStrokeIndex !== undefined) copy.rawStrokeIndex = st.rawStrokeIndex;
    if (st.autoCompleted) copy.autoCompleted = true;
    return copy;
  });
}

function spansToUserStroke(
  graph: BaseGraph,
  spans: EdgeSpan[],
  rawStrokeIndex: number | undefined,
  confidence: number,
  autoCompleted: boolean,
): UserStroke | null {
  const rawSegments: RouteSegment[] = [];
  const timing: { time: number; distance: number }[] = [];
  let accDist = 0;

  for (const sp of spans) {
    const e = graph.edges[sp.edgeId];
    const segs = edgeSliceToRouteSegments(
      graph,
      sp.edgeId,
      sp.fromU,
      sp.toU,
      sp.dir,
    );
    if (!segs.length) continue;
    const spanLen = segs.reduce(
      (s, r) => s + routeSegmentLength(graph, r),
      0,
    );
    const uDelta = Math.abs(sp.toU - sp.fromU);
    if (!autoCompleted && sp.samples.length) {
      for (const sm of sp.samples) {
        const frac =
          uDelta > 1e-5
            ? clamp(Math.abs(sm.u - sp.fromU) / uDelta, 0, 1)
            : 0;
        const d = accDist + spanLen * frac;
        const prev = timing[timing.length - 1];
        if (!prev || (sm.time >= prev.time && d >= prev.distance)) {
          timing.push({ time: sm.time, distance: d });
        }
      }
    }
    accDist += spanLen;
    rawSegments.push(...segs);
  }

  const segments = mergeRouteSegments(rawSegments);
  if (!segments.length) return null;

  const startTime = spans[0]?.startTime ?? 0;
  const endTime = spans[spans.length - 1]?.endTime ?? startTime;

  const stroke: UserStroke = {
    segments,
    startTime,
    endTime,
    confidence,
  };
  if (rawStrokeIndex !== undefined) stroke.rawStrokeIndex = rawStrokeIndex;
  if (autoCompleted) stroke.autoCompleted = true;
  if (!autoCompleted && timing.length >= 2) stroke.timing = timing;
  return stroke;
}

function buildAutoCompletedStrokes(
  graph: BaseGraph,
  missingPieces: { edgeId: number; fromU: number; toU: number }[],
): UserStroke[] {
  if (!missingPieces.length) return [];
  // Chain adjacent missing edge pieces along connected nodes for clean completion
  const remaining = missingPieces.slice();
  const strokes: UserStroke[] = [];

  while (remaining.length) {
    const first = remaining.shift()!;
    const chain: EdgeSpan[] = [
      {
        edgeId: first.edgeId,
        dir: 1,
        fromU: first.fromU,
        toU: first.toU,
        disconnectedBefore: false,
        startTime: 0,
        endTime: 0,
        samples: [],
      },
    ];

    let extended = true;
    while (extended) {
      extended = false;
      const tail = chain[chain.length - 1];
      const tailEdge = graph.edges[tail.edgeId];
      if (tail.toU < 0.999) break;
      const tailNode = tailEdge.endNode;
      const nextIdx = remaining.findIndex(
        (m) => m.fromU <= 0.001 && graph.edges[m.edgeId].startNode === tailNode,
      );
      if (nextIdx >= 0) {
        const next = remaining.splice(nextIdx, 1)[0];
        chain.push({
          edgeId: next.edgeId,
          dir: 1,
          fromU: next.fromU,
          toU: next.toU,
          disconnectedBefore: false,
          startTime: 0,
          endTime: 0,
          samples: [],
        });
        extended = true;
      }
    }

    const stroke = spansToUserStroke(graph, chain, undefined, 0, true);
    if (stroke) strokes.push(stroke);
  }

  return strokes;
}

function derivePhases(
  graph: BaseGraph,
  strokes: UserStroke[],
  basePhaseEnds: number[][],
  baseJoinAfter: number[],
): { phaseEnds: number[][]; joinAfter: number[] } {
  if (!strokes.length) return { phaseEnds: [], joinAfter: [] };

  // Compute stroke lengths and cumulative segment lengths for each matched stroke
  const strokeSegLens = strokes.map((st) =>
    st.segments.map((r) => routeSegmentLength(graph, r)),
  );
  const strokeTotals = strokeSegLens.map((arr) =>
    Math.max(1e-4, arr.reduce((a, b) => a + b, 0)),
  );

  // Locate base phase boundary points (pathId, segId, t) in the user's matched strokes
  const baseSteps =
    basePhaseEnds.length === graph.basePaths.length
      ? teachingSteps(basePhaseEnds, baseJoinAfter).slice(0, -1)
      : [];

  const locateBasePoint = (
    pathId: number,
    fracAlongPath: number,
  ): { strokeIdx: number; strokeFrac: number } | null => {
    const targetS = fracAlongPath * (graph.pathTotals[pathId] ?? 0);
    const segs = graph.parsedPaths[pathId];
    const cum = graph.pathCumLengths[pathId];
    if (!segs?.length) return null;
    let segId = 0;
    while (segId < segs.length - 1 && cum[segId + 1] < targetS) segId++;
    const seg = segs[segId];
    const segFrac =
      seg.length > 1e-6 ? clamp((targetS - cum[segId]) / seg.length, 0, 1) : 0;

    for (let si = 0; si < strokes.length; si++) {
      let acc = 0;
      const st = strokes[si];
      for (let ri = 0; ri < st.segments.length; ri++) {
        const r = st.segments[ri];
        const rLen = strokeSegLens[si][ri];
        if (r.sourcePathId === pathId && r.sourceSegmentId === segId) {
          const lo = Math.min(r.fromT, r.toT);
          const hi = Math.max(r.fromT, r.toT);
          if (segFrac >= lo - 0.04 && segFrac <= hi + 0.04) {
            const clampedT = clamp(segFrac, lo, hi);
            const spanT = Math.max(1e-5, hi - lo);
            const localFrac = r.reversed
              ? (hi - clampedT) / spanT
              : (clampedT - lo) / spanT;
            return {
              strokeIdx: si,
              strokeFrac: clamp((acc + rLen * localFrac) / strokeTotals[si], 0, 1),
            };
          }
        }
        acc += rLen;
      }
    }
    return null;
  };

  if (baseSteps.length) {
    const mapped: { strokeIdx: number; strokeFrac: number; globalPos: number }[] =
      [];
    for (const step of baseSteps) {
      const pid = step.lastStroke ?? step.stroke;
      const loc = locateBasePoint(pid, step.to);
      if (loc) {
        mapped.push({
          ...loc,
          globalPos: loc.strokeIdx + loc.strokeFrac,
        });
      }
    }

    // If all base phase boundaries occur in strictly increasing order along the user's strokes,
    // preserve exact educational phase alignment without forcing unrelated user strokes to merge.
    const ordered =
      mapped.length === baseSteps.length &&
      mapped.every(
        (m, i) => i === 0 || m.globalPos > mapped[i - 1].globalPos + 0.04,
      );

    if (ordered && strokes.length === 1) {
      const cuts = mapped
        .map((m) => m.strokeFrac)
        .filter((f) => f > 0.04 && f < 0.96);
      return { phaseEnds: [[...cuts, 1]], joinAfter: [] };
    }

    if (ordered && strokes.length === graph.basePaths.length) {
      const ends = strokes.map(() => [1]);
      const joins = new Set<number>();
      // Only join consecutive strokes if they actually belong to the same base step
      for (let i = 0; i < strokes.length - 1; i++) {
        const hasCutAtBoundary = mapped.some(
          (m) =>
            (m.strokeIdx === i && m.strokeFrac >= 0.94) ||
            (m.strokeIdx === i + 1 && m.strokeFrac <= 0.06),
        );
        if (!hasCutAtBoundary && baseJoinAfter.includes(i)) {
          joins.add(i);
        }
      }
      for (const m of mapped) {
        if (m.strokeFrac > 0.05 && m.strokeFrac < 0.95) {
          const row = ends[m.strokeIdx];
          if (row.every((v) => Math.abs(v - m.strokeFrac) > 0.04)) {
            row.splice(row.length - 1, 0, m.strokeFrac);
            row.sort((a, b) => a - b);
          }
        }
      }
      return { phaseEnds: ends, joinAfter: [...joins].sort((a, b) => a - b) };
    }
  }

  // User changed stroke order, reversed direction, or split strokes:
  // Respect each pen stroke cleanly; for a single stroke, use mapped internal cuts if any.
  if (strokes.length === 1 && baseSteps.length) {
    const internal: number[] = [];
    for (const step of baseSteps) {
      const pid = step.lastStroke ?? step.stroke;
      const loc = locateBasePoint(pid, step.to);
      if (loc && loc.strokeFrac > 0.1 && loc.strokeFrac < 0.9) {
        internal.push(loc.strokeFrac);
      }
    }
    internal.sort((a, b) => a - b);
    const dedup = internal.filter(
      (f, i, arr) => i === 0 || f - arr[i - 1] > 0.12,
    );
    if (dedup.length) {
      return { phaseEnds: [[...dedup.slice(0, 3), 1]], joinAfter: [] };
    }
  }

  return {
    phaseEnds: strokes.map(() => [1]),
    joinAfter: [],
  };
}

/**
 * Matches raw user handwriting against canonical base SVG paths.
 * Outputs exact subdivided/reversed Bézier paths from the base SVG
 * in the user's stroke order, direction, and segmentation.
 */
export function matchHandwritingToBase(
  basePaths: string[],
  recording: Recording,
  basePhaseEnds: number[][] = [],
  baseJoinAfter: number[] = [],
): MatchResult {
  const graph = buildBaseGraph(basePaths);
  const hypotheses = buildTransformHypotheses(graph, recording);

  let bestHypResult: {
    score: number;
    strokeOuts: StrokeViterbiOut[];
    prepared: PreparedStroke[];
    revisitedCount: number;
  } | null = null;

  for (const tf of hypotheses) {
    const visitedBins = new Map<number, Uint8Array>();
    for (const cid of graph.canonicalEdges) {
      visitedBins.set(cid, new Uint8Array(BINS));
    }

    const prepared: PreparedStroke[] = [];
    for (let i = 0; i < recording.length; i++) {
      const ps = prepareStroke(recording[i], i, tf);
      if (ps) prepared.push(ps);
    }

    const strokeOuts: StrokeViterbiOut[] = [];
    let totalCost = 0;
    let totalPts = 0;
    let revisitedCount = 0;

    for (const ps of prepared) {
      const out = runViterbiStroke(graph, ps, visitedBins);
      revisitedCount += markVisited(graph, out.spans, visitedBins);
      strokeOuts.push(out);
      totalCost += out.totalCost;
      totalPts += out.pointCount;
    }

    const avgScore = totalCost / Math.max(1, totalPts) + tf.regPenalty;
    if (!bestHypResult || avgScore < bestHypResult.score) {
      bestHypResult = {
        score: avgScore,
        strokeOuts,
        prepared,
        revisitedCount,
      };
    }
  }

  if (!bestHypResult) {
    return {
      paths: basePaths.slice(),
      phaseEnds: basePhaseEnds.length
        ? basePhaseEnds.map((r) => r.slice())
        : basePaths.map(() => [1]),
      joinAfter: baseJoinAfter.slice(),
      route: {
        strokes: [],
        coverage: 0,
        confidence: 0,
        missing: [],
        autoCompletedCount: 0,
        revisitedCount: 0,
      },
    };
  }

  const allSpans = bestHypResult.strokeOuts.map((o) => o.spans);
  weldSplitSeams(graph, allSpans);

  // Compute canonical coverage across all matched user strokes
  const coveredByCanon = new Map<number, Interval[]>();
  for (const cid of graph.canonicalEdges) coveredByCanon.set(cid, []);

  for (const spans of allSpans) {
    for (const sp of spans) {
      const e = graph.edges[sp.edgeId];
      const uA = e.canonicalFlipped ? 1 - sp.fromU : sp.fromU;
      const uB = e.canonicalFlipped ? 1 - sp.toU : sp.toU;
      coveredByCanon.get(e.canonicalId)!.push([uA, uB]);
    }
  }

  // Absorb tiny uncovered tip gaps adjacent to a matched user stroke endpoint
  for (const cid of graph.canonicalEdges) {
    const e = graph.edges[cid];
    const merged = mergeIntervals(coveredByCanon.get(cid)!);
    if (!merged.length) continue;

    // Tiny gap at start [0, firstStart]
    if (merged[0][0] > 1e-4 && merged[0][0] * e.length <= 24) {
      for (const spans of allSpans) {
        for (const sp of spans) {
          const se = graph.edges[sp.edgeId];
          if (se.canonicalId !== cid) continue;
          const uFrom = se.canonicalFlipped ? 1 - sp.fromU : sp.fromU;
          const uTo = se.canonicalFlipped ? 1 - sp.toU : sp.toU;
          if (Math.abs(uFrom - merged[0][0]) < 0.02) {
            sp.fromU = se.canonicalFlipped ? 1 : 0;
            merged[0][0] = 0;
            break;
          }
          if (Math.abs(uTo - merged[0][0]) < 0.02) {
            sp.toU = se.canonicalFlipped ? 1 : 0;
            merged[0][0] = 0;
            break;
          }
        }
      }
    }

    // Tiny gap at end [lastEnd, 1]
    const last = merged[merged.length - 1];
    if (last[1] < 1 - 1e-4 && (1 - last[1]) * e.length <= 24) {
      for (const spans of allSpans) {
        for (const sp of spans) {
          const se = graph.edges[sp.edgeId];
          if (se.canonicalId !== cid) continue;
          const uFrom = se.canonicalFlipped ? 1 - sp.fromU : sp.fromU;
          const uTo = se.canonicalFlipped ? 1 - sp.toU : sp.toU;
          if (Math.abs(uFrom - last[1]) < 0.02) {
            sp.fromU = se.canonicalFlipped ? 0 : 1;
            last[1] = 1;
            break;
          }
          if (Math.abs(uTo - last[1]) < 0.02) {
            sp.toU = se.canonicalFlipped ? 0 : 1;
            last[1] = 1;
            break;
          }
        }
      }
    }
  }

  // Build user-matched strokes first so we can verify true spatial coverage
  // against the actual emitted Bézier geometry (eliminating spurious duplicate
  // autoCompleted stubs on retraced loops / overlapping base curves).
  const strokes: UserStroke[] = [];
  let confSum = 0;
  let confWeight = 0;
  let jumpCount = 0;

  for (let i = 0; i < allSpans.length; i++) {
    const out = bestHypResult.strokeOuts[i];
    const ps = bestHypResult.prepared[i];
    const { strokes: parts, jumps } = spansToContinuousStrokes(
      graph,
      allSpans[i],
      ps.rawStrokeIndex,
      out.confidence,
      false,
    );
    jumpCount += jumps;
    for (const st of parts) {
      strokes.push(st);
    }
    if (parts.length) {
      confSum += out.confidence * out.pointCount;
      confWeight += out.pointCount;
    }
  }

  const emittedPts: XY[] = [];
  for (const st of strokes) {
    const d = routeToSvgPath(st.segments, graph.parsedPaths);
    if (d) emittedPts.push(...samplePathPoints(d, 3));
  }

  const isSpatiallyCovered = (
    edgeId: number,
    fromU: number,
    toU: number,
  ): boolean => {
    if (!emittedPts.length) return false;
    const segs = edgeSliceToRouteSegments(graph, edgeId, fromU, toU, 1);
    const d = routeToSvgPath(segs, graph.parsedPaths);
    if (!d) return true;
    const pts = samplePathPoints(d, 4);
    const COVER_R = 4.2;
    for (const p of pts) {
      let best = Infinity;
      for (const q of emittedPts) {
        const dd = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (dd < best) best = dd;
        if (best <= COVER_R) break;
      }
      if (best > COVER_R) return false;
    }
    return true;
  };

  // Recompute final coverage & identify genuinely missing canonical intervals
  for (const cid of graph.canonicalEdges) coveredByCanon.set(cid, []);
  for (const spans of allSpans) {
    for (const sp of spans) {
      const e = graph.edges[sp.edgeId];
      const uA = e.canonicalFlipped ? 1 - sp.fromU : sp.fromU;
      const uB = e.canonicalFlipped ? 1 - sp.toU : sp.toU;
      coveredByCanon.get(e.canonicalId)!.push([uA, uB]);
    }
  }

  let totalCanonLen = 0;
  let coveredCanonLen = 0;
  const missingPieces: { edgeId: number; fromU: number; toU: number }[] = [];
  const missingSegments: RouteSegment[] = [];

  const checkGap = (cid: number, eLen: number, a: number, b: number) => {
    const gapLen = (b - a) * eLen;
    if (gapLen <= 2.5 && !(eLen < 10 && gapLen > 0.4)) {
      coveredCanonLen += gapLen;
      return;
    }
    if (gapLen >= 10 && isSpatiallyCovered(cid, a, b)) {
      coveredCanonLen += gapLen;
      return;
    }
    missingPieces.push({ edgeId: cid, fromU: a, toU: b });
    missingSegments.push(...edgeSliceToRouteSegments(graph, cid, a, b, 1));
  };

  for (const cid of graph.canonicalEdges) {
    const e = graph.edges[cid];
    totalCanonLen += e.length;
    const merged = mergeIntervals(coveredByCanon.get(cid)!);
    let cursor = 0;
    for (const [a, b] of merged) {
      if (a > cursor + 1e-4) checkGap(cid, e.length, cursor, a);
      coveredCanonLen += (b - a) * e.length;
      cursor = b;
    }
    if (1 - cursor > 1e-4) checkGap(cid, e.length, cursor, 1);
  }

  const autoStrokes = buildAutoCompletedStrokes(graph, missingPieces);
  strokes.push(...autoStrokes);

  // Enforce strictly single-M continuous paths (never draw multiple subpaths simultaneously)
  const continuousStrokes: UserStroke[] = [];
  for (const st of strokes) {
    continuousStrokes.push(...splitStrokeByContinuity(graph, st));
  }

  // Convert each UserStroke strictly via exact De Casteljau Bézier serialization
  const paths: string[] = [];
  const validStrokes: UserStroke[] = [];
  for (const st of continuousStrokes) {
    const d = routeToSvgPath(st.segments, graph.parsedPaths, 1.5, 8.5);
    if (d) {
      paths.push(d);
      validStrokes.push(st);
    }
  }

  if (!paths.length) {
    return {
      paths: basePaths.slice(),
      phaseEnds: basePhaseEnds.length
        ? basePhaseEnds.map((r) => r.slice())
        : basePaths.map(() => [1]),
      joinAfter: baseJoinAfter.slice(),
      route: {
        strokes: [],
        coverage: 0,
        confidence: 0,
        missing: missingSegments,
        autoCompletedCount: 0,
        revisitedCount: 0,
        jumpCount,
        quality: "poor",
      },
    };
  }

  const { phaseEnds, joinAfter } = derivePhases(
    graph,
    validStrokes,
    basePhaseEnds,
    baseJoinAfter,
  );

  const coverage =
    totalCanonLen > 1e-5 ? clamp(coveredCanonLen / totalCanonLen, 0, 1) : 1;
  const confidence = confWeight > 0 ? clamp(confSum / confWeight, 0, 1) : 0;
  const finalAutoCount = validStrokes.filter((st) => st.autoCompleted).length;

  let quality: MatchQuality = "good";
  if (
    confidence < 0.32 ||
    coverage < 0.38 ||
    (coverage < 0.55 && confidence < 0.48) ||
    (finalAutoCount >= 3 && coverage < 0.65) ||
    (jumpCount >= 3 && confidence < 0.55)
  ) {
    quality = "poor";
  } else if (finalAutoCount > 0 || coverage < 0.8 || confidence < 0.45) {
    quality = "partial";
  }

  return {
    paths,
    phaseEnds,
    joinAfter,
    route: {
      strokes: validStrokes,
      coverage,
      confidence,
      missing: missingSegments,
      autoCompletedCount: finalAutoCount,
      revisitedCount: bestHypResult.revisitedCount,
      jumpCount,
      quality,
    },
  };
}
