import type { RouteSegment, XY } from "./model";
import {
  curvatureSeg,
  evalSeg,
  lengthAtT,
  parseSvgPath,
  tAtLength,
  tangentSeg,
  type PathSeg,
} from "./bezier.ts";

const dist = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export type EdgePiece = {
  sourcePathId: number;
  sourceSegmentId: number;
  fromT: number;
  toT: number;
  segStartS: number; // arc length from start of PathSeg to fromT
  segEndS: number; // arc length from start of PathSeg to toT
  edgeStartS: number; // arc length from start of GraphEdge
  edgeEndS: number;
};

export type GraphEdge = {
  id: number;
  pathId: number;
  pathStartS: number;
  pathEndS: number;
  length: number;
  pieces: EdgePiece[];
  startNode: number;
  endNode: number;
  startPt: XY;
  endPt: XY;
  startTan: XY;
  endTan: XY;
  canonicalId: number;
  canonicalFlipped: boolean;
  samples: XY[];
};

export type GraphNode = {
  id: number;
  x: number;
  y: number;
  edges: { edgeId: number; dir: 1 | -1 }[];
};

export type GraphState = {
  id: number;
  edgeId: number;
  canonicalId: number;
  dir: 1 | -1;
  u: number; // 0..1 along native forward edge
  canonicalU: number; // 0..1 along canonical representative
  arcS: number; // distance from start of this directed traversal
  x: number;
  y: number;
  tx: number;
  ty: number;
  curvature: number;
  isJunction: boolean;
};

export type BaseGraph = {
  basePaths: string[];
  parsedPaths: PathSeg[][];
  pathCumLengths: number[][];
  pathTotals: number[];
  edges: GraphEdge[];
  canonicalEdges: number[];
  nodes: GraphNode[];
  states: GraphState[];
  edgeStates: { fwd: number[]; rev: number[] }[];
  nodeDist: number[][];
  bbox: [number, number, number, number];
};

type FineSample = {
  pathId: number;
  segId: number;
  t: number;
  s: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
};

function evalEdgeAtS(
  parsedPaths: PathSeg[][],
  edge: Pick<GraphEdge, "pieces" | "length">,
  s: number,
) {
  const clamped = Math.max(0, Math.min(edge.length, s));
  let piece = edge.pieces[edge.pieces.length - 1];
  for (let i = 0; i < edge.pieces.length; i++) {
    if (clamped <= edge.pieces[i].edgeEndS + 1e-6) {
      piece = edge.pieces[i];
      break;
    }
  }
  const seg = parsedPaths[piece.sourcePathId][piece.sourceSegmentId];
  const localS = Math.max(
    piece.segStartS,
    Math.min(piece.segEndS, piece.segStartS + (clamped - piece.edgeStartS)),
  );
  const t = tAtLength(seg, seg.lut, localS);
  const pt = evalSeg(seg, t);
  const tan = tangentSeg(seg, t);
  const curv = curvatureSeg(seg, t);
  return { pt, tan, curv, piece, t };
}

function mergeSortedCuts(raw: number[], total: number, tol = 8): number[] {
  const sorted = raw
    .map((v) => Math.max(0, Math.min(total, v)))
    .sort((a, b) => a - b);
  const out: number[] = [0];
  for (const v of sorted) {
    if (v <= tol || total - v <= tol) continue;
    if (v - out[out.length - 1] >= tol) out.push(v);
  }
  if (total > 1e-5) out.push(total);
  else if (out.length === 1) out.push(total);
  return out;
}

export function buildBaseGraph(basePaths: string[]): BaseGraph {
  const parsedPaths = basePaths.map((d, i) => parseSvgPath(d, i));
  const pathCumLengths: number[][] = [];
  const pathTotals: number[] = [];
  const fineByPath: FineSample[][] = [];

  for (let p = 0; p < parsedPaths.length; p++) {
    const segs = parsedPaths[p];
    const cum = [0];
    for (const s of segs) cum.push(cum[cum.length - 1] + s.length);
    const total = cum[cum.length - 1];
    pathCumLengths.push(cum);
    pathTotals.push(total);

    const fine: FineSample[] = [];
    if (segs.length) {
      const count = total < 3 ? 1 : Math.max(2, Math.ceil(total / 3));
      let k = 0;
      for (let i = 0; i <= count; i++) {
        const s = (total * i) / count;
        while (k < segs.length - 1 && cum[k + 1] < s) k++;
        const seg = segs[k];
        const t = tAtLength(seg, seg.lut, s - cum[k]);
        const [x, y] = evalSeg(seg, t);
        const [tx, ty] = tangentSeg(seg, t);
        fine.push({ pathId: p, segId: k, t, s, x, y, tx, ty });
      }
    }
    fineByPath.push(fine);
  }

  // 1. Collect junction & overlap cutpoints on each path
  const rawCuts: number[][] = pathTotals.map((t) => [0, t]);

  // Sharp corners / cusps between segments on the same path
  for (let p = 0; p < parsedPaths.length; p++) {
    const segs = parsedPaths[p];
    const cum = pathCumLengths[p];
    for (let i = 1; i < segs.length; i++) {
      if (segs[i].subpath !== segs[i - 1].subpath) {
        rawCuts[p].push(cum[i]);
        continue;
      }
      const tPrev = tangentSeg(segs[i - 1], 1);
      const tNext = tangentSeg(segs[i], 0);
      const dot = tPrev[0] * tNext[0] + tPrev[1] * tNext[1];
      if (dot < 0.15) rawCuts[p].push(cum[i]);
    }
  }

  // Crossings, T-junctions, and retraced overlaps
  const JUNCTION_R = 7.5;
  const SELF_ARC_SEP = 34;
  for (let p = 0; p < fineByPath.length; p++) {
    const fp = fineByPath[p];
    if (fp.length < 2) continue;
    const minDist = new Float64Array(fp.length).fill(Infinity);
    const partnerPath = new Int32Array(fp.length).fill(-1);
    const partnerS = new Float64Array(fp.length);

    for (let i = 0; i < fp.length; i++) {
      const a = fp[i];
      for (let q = 0; q < fineByPath.length; q++) {
        const fq = fineByPath[q];
        for (let j = 0; j < fq.length; j++) {
          const b = fq[j];
          if (p === q && Math.abs(a.s - b.s) <= SELF_ARC_SEP) continue;
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < minDist[i]) {
            minDist[i] = d;
            partnerPath[i] = q;
            partnerS[i] = b.s;
          }
        }
      }
    }

    let i = 0;
    while (i < fp.length) {
      if (minDist[i] > JUNCTION_R) {
        i++;
        continue;
      }
      const start = i;
      while (i + 1 < fp.length && minDist[i + 1] <= JUNCTION_R) i++;
      const end = i;
      const runLen = fp[end].s - fp[start].s;
      if (runLen <= 22) {
        let best = start;
        for (let k = start + 1; k <= end; k++) {
          if (minDist[k] < minDist[best]) best = k;
        }
        rawCuts[p].push(fp[best].s);
        if (partnerPath[best] >= 0) rawCuts[partnerPath[best]].push(partnerS[best]);
      } else {
        // Long retraced overlap (e.g. Sinhala head loop, vertical retrace):
        // mark both boundaries of the overlap interval.
        rawCuts[p].push(fp[start].s, fp[end].s);
        if (partnerPath[start] >= 0)
          rawCuts[partnerPath[start]].push(partnerS[start]);
        if (partnerPath[end] >= 0)
          rawCuts[partnerPath[end]].push(partnerS[end]);
      }
      i++;
    }
  }

  // 2. Slice each path at merged cutpoints into atomic GraphEdges
  const edges: GraphEdge[] = [];
  for (let p = 0; p < parsedPaths.length; p++) {
    const segs = parsedPaths[p];
    const cum = pathCumLengths[p];
    const total = pathTotals[p];
    if (!segs.length) continue;
    const cuts = mergeSortedCuts(rawCuts[p], total, total < 20 ? 0.5 : 9);
    for (let c = 0; c < cuts.length - 1; c++) {
      const s0 = cuts[c],
        s1 = cuts[c + 1];
      if (s1 - s0 < 1e-4) continue;
      const pieces: EdgePiece[] = [];
      let acc = 0;
      for (let k = 0; k < segs.length; k++) {
        const a = Math.max(s0, cum[k]);
        const b = Math.min(s1, cum[k + 1]);
        if (b - a <= 1e-5) continue;
        const seg = segs[k];
        const segStartS = a - cum[k];
        const segEndS = b - cum[k];
        const fromT = segStartS <= 1e-5 ? 0 : tAtLength(seg, seg.lut, segStartS);
        const toT =
          seg.length - segEndS <= 1e-5 ? 1 : tAtLength(seg, seg.lut, segEndS);
        if (toT - fromT <= 1e-6) continue;
        pieces.push({
          sourcePathId: p,
          sourceSegmentId: k,
          fromT,
          toT,
          segStartS,
          segEndS,
          edgeStartS: acc,
          edgeEndS: acc + (b - a),
        });
        acc += b - a;
      }
      if (!pieces.length) continue;
      const length = acc;
      const startInfo = evalEdgeAtS(parsedPaths, { pieces, length }, 0);
      const endInfo = evalEdgeAtS(parsedPaths, { pieces, length }, length);
      const samples: XY[] = [];
      for (let m = 0; m <= 8; m++) {
        samples.push(
          evalEdgeAtS(parsedPaths, { pieces, length }, (length * m) / 8).pt,
        );
      }
      edges.push({
        id: edges.length,
        pathId: p,
        pathStartS: s0,
        pathEndS: s1,
        length,
        pieces,
        startNode: -1,
        endNode: -1,
        startPt: startInfo.pt,
        endPt: endInfo.pt,
        startTan: startInfo.tan,
        endTan: endInfo.tan,
        canonicalId: edges.length,
        canonicalFlipped: false,
        samples,
      });
    }
  }

  // 3. Cluster edge endpoints into GraphNodes
  type Endpoint = { edgeId: number; isEnd: boolean; pt: XY };
  const endpoints: Endpoint[] = [];
  for (const e of edges) {
    endpoints.push({ edgeId: e.id, isEnd: false, pt: e.startPt });
    endpoints.push({ edgeId: e.id, isEnd: true, pt: e.endPt });
  }
  const nodeClusters: { pts: XY[]; members: Endpoint[] }[] = [];
  const NODE_TOL = 8;
  for (const ep of endpoints) {
    const edgeLen = edges[ep.edgeId].length;
    let bestIdx = -1,
      bestDist = NODE_TOL;
    for (let i = 0; i < nodeClusters.length; i++) {
      const c = nodeClusters[i];
      // Never collapse a short non-loop edge's own start and end into the same node
      if (
        edgeLen < 36 &&
        c.members.some((m) => m.edgeId === ep.edgeId && m.isEnd !== ep.isEnd)
      )
        continue;
      const cx = c.pts.reduce((s, v) => s + v[0], 0) / c.pts.length;
      const cy = c.pts.reduce((s, v) => s + v[1], 0) / c.pts.length;
      const d = Math.hypot(ep.pt[0] - cx, ep.pt[1] - cy);
      if (d < bestDist && c.pts.every((q) => dist(q, ep.pt) <= 12)) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      nodeClusters[bestIdx].pts.push(ep.pt);
      nodeClusters[bestIdx].members.push(ep);
    } else {
      nodeClusters.push({ pts: [ep.pt], members: [ep] });
    }
  }

  const nodes: GraphNode[] = nodeClusters.map((c, id) => {
    const x = c.pts.reduce((s, v) => s + v[0], 0) / c.pts.length;
    const y = c.pts.reduce((s, v) => s + v[1], 0) / c.pts.length;
    const incident: { edgeId: number; dir: 1 | -1 }[] = [];
    for (const m of c.members) {
      if (m.isEnd) {
        edges[m.edgeId].endNode = id;
        incident.push({ edgeId: m.edgeId, dir: -1 });
      } else {
        edges[m.edgeId].startNode = id;
        incident.push({ edgeId: m.edgeId, dir: 1 });
      }
    }
    return { id, x, y, edges: incident };
  });

  // 4. Group spatially equivalent (retraced/overlapping) edges into canonical arcs
  // Use tight 5.0px tolerance so genuine retraces (Sinhala head loops, vertical retraces)
  // unify while distinct legs of a narrow V-cusp (like ඛ) remain separate.
  const canonicalEdges: number[] = [];
  for (let i = 0; i < edges.length; i++) {
    const ei = edges[i];
    let matched = -1;
    let flipped = false;
    for (const cid of canonicalEdges) {
      const ec = edges[cid];
      const lenRatio =
        Math.abs(ei.length - ec.length) / Math.max(1, ei.length, ec.length);
      if (lenRatio > 0.35) continue;
      let maxFwd = 0,
        maxRev = 0;
      const n = ei.samples.length;
      for (let k = 0; k < n; k++) {
        maxFwd = Math.max(maxFwd, dist(ei.samples[k], ec.samples[k]));
        maxRev = Math.max(maxRev, dist(ei.samples[k], ec.samples[n - 1 - k]));
      }
      if (maxFwd <= 6.5 || maxRev <= 2.5) {
        matched = cid;
        flipped = maxRev < maxFwd;
        break;
      }
    }
    if (matched >= 0) {
      ei.canonicalId = matched;
      ei.canonicalFlipped = flipped;
    } else {
      ei.canonicalId = ei.id;
      ei.canonicalFlipped = false;
      canonicalEdges.push(ei.id);
    }
  }

  // 5. Build directed Viterbi state space along each edge
  const states: GraphState[] = [];
  const edgeStates: { fwd: number[]; rev: number[] }[] = [];
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;

  for (const e of edges) {
    const steps = e.length < 4 ? 1 : Math.max(2, Math.ceil(e.length / 5.5));
    const fwd: number[] = [];
    const rev: number[] = [];

    for (let k = 0; k <= steps; k++) {
      const u = k / steps;
      const s = u * e.length;
      const { pt, tan, curv } = evalEdgeAtS(parsedPaths, e, s);
      minX = Math.min(minX, pt[0]);
      minY = Math.min(minY, pt[1]);
      maxX = Math.max(maxX, pt[0]);
      maxY = Math.max(maxY, pt[1]);
      const canonicalU = e.canonicalFlipped ? 1 - u : u;
      const isJunction = k === 0 || k === steps;
      const id = states.length;
      states.push({
        id,
        edgeId: e.id,
        canonicalId: e.canonicalId,
        dir: 1,
        u,
        canonicalU,
        arcS: s,
        x: pt[0],
        y: pt[1],
        tx: tan[0],
        ty: tan[1],
        curvature: curv,
        isJunction,
      });
      fwd.push(id);
    }
    for (let k = 0; k <= steps; k++) {
      const u = 1 - k / steps;
      const s = u * e.length;
      const { pt, tan, curv } = evalEdgeAtS(parsedPaths, e, s);
      const canonicalU = e.canonicalFlipped ? 1 - u : u;
      const isJunction = k === 0 || k === steps;
      const id = states.length;
      states.push({
        id,
        edgeId: e.id,
        canonicalId: e.canonicalId,
        dir: -1,
        u,
        canonicalU,
        arcS: e.length - s,
        x: pt[0],
        y: pt[1],
        tx: -tan[0],
        ty: -tan[1],
        curvature: -curv,
        isJunction,
      });
      rev.push(id);
    }
    edgeStates.push({ fwd, rev });
  }

  // 6. All-pairs shortest distances between GraphNodes (Floyd-Warshall)
  const V = nodes.length;
  const nodeDist: number[][] = Array.from({ length: V }, (_, i) =>
    Array.from({ length: V }, (_, j) => (i === j ? 0 : Infinity)),
  );
  for (const e of edges) {
    const a = e.startNode,
      b = e.endNode;
    if (e.length < nodeDist[a][b]) {
      nodeDist[a][b] = e.length;
      nodeDist[b][a] = e.length;
    }
  }
  for (let k = 0; k < V; k++) {
    for (let i = 0; i < V; i++) {
      if (!Number.isFinite(nodeDist[i][k])) continue;
      for (let j = 0; j < V; j++) {
        const alt = nodeDist[i][k] + nodeDist[k][j];
        if (alt < nodeDist[i][j]) nodeDist[i][j] = alt;
      }
    }
  }

  const bbox: [number, number, number, number] = Number.isFinite(minX)
    ? [minX, minY, Math.max(1, maxX - minX), Math.max(1, maxY - minY)]
    : [0, 0, 500, 400];

  return {
    basePaths,
    parsedPaths,
    pathCumLengths,
    pathTotals,
    edges,
    canonicalEdges,
    nodes,
    states,
    edgeStates,
    nodeDist,
    bbox,
  };
}

/**
 * Exact O(1) directed graph distance from state q1 to state q2.
 */
export function geodesicDistance(
  graph: BaseGraph,
  q1: GraphState,
  q2: GraphState,
): number {
  if (q1.edgeId === q2.edgeId && q1.dir === q2.dir && q2.arcS >= q1.arcS) {
    return q2.arcS - q1.arcS;
  }
  const e1 = graph.edges[q1.edgeId];
  const e2 = graph.edges[q2.edgeId];
  const vOut = q1.dir === 1 ? e1.endNode : e1.startNode;
  const vIn = q2.dir === 1 ? e2.startNode : e2.endNode;
  const via = graph.nodeDist[vOut][vIn];
  if (!Number.isFinite(via)) return Infinity;
  return e1.length - q1.arcS + via + q2.arcS;
}

/**
 * Converts a sub-interval along a GraphEdge into exact RouteSegments
 * referencing the original base SVG Bézier segments.
 */
export function edgeSliceToRouteSegments(
  graph: BaseGraph,
  edgeId: number,
  fromU: number,
  toU: number,
  dir: 1 | -1,
): RouteSegment[] {
  const edge = graph.edges[edgeId];
  if (!edge || edge.length < 1e-6) return [];
  const loU = Math.max(0, Math.min(1, Math.min(fromU, toU)));
  const hiU = Math.max(0, Math.min(1, Math.max(fromU, toU)));
  if (hiU - loU < 1e-5) return [];

  const s0 = loU * edge.length;
  const s1 = hiU * edge.length;
  const fwd: RouteSegment[] = [];

  for (const piece of edge.pieces) {
    const a = Math.max(s0, piece.edgeStartS);
    const b = Math.min(s1, piece.edgeEndS);
    if (b - a <= 1e-5) continue;
    const seg = graph.parsedPaths[piece.sourcePathId][piece.sourceSegmentId];
    const segA = piece.segStartS + (a - piece.edgeStartS);
    const segB = piece.segStartS + (b - piece.edgeStartS);
    const tA =
      segA <= 1e-5
        ? 0
        : Math.abs(segA - piece.segStartS) <= 1e-5
          ? piece.fromT
          : tAtLength(seg, seg.lut, segA);
    const tB =
      seg.length - segB <= 1e-5
        ? 1
        : Math.abs(segB - piece.segEndS) <= 1e-5
          ? piece.toT
          : tAtLength(seg, seg.lut, segB);
    if (tB - tA <= 1e-5) continue;
    fwd.push({
      sourcePathId: piece.sourcePathId,
      sourceSegmentId: piece.sourceSegmentId,
      fromT: tA,
      toT: tB,
      reversed: false,
    });
  }

  if (dir === 1) return fwd;
  return fwd.reverse().map((r) => ({
    sourcePathId: r.sourcePathId,
    sourceSegmentId: r.sourceSegmentId,
    fromT: r.toT,
    toT: r.fromT,
    reversed: true,
  }));
}

/**
 * Returns shortest node-to-node path of directed edges between vFrom and vTo.
 * Used when Viterbi skips a tiny intermediate edge in one user step.
 */
export function shortestEdgeChain(
  graph: BaseGraph,
  vFrom: number,
  vTo: number,
  preferPathId?: number,
  preferDir?: 1 | -1,
): { edgeId: number; dir: 1 | -1 }[] | null {
  if (vFrom === vTo) return [];
  const V = graph.nodes.length;
  const best = new Float64Array(V).fill(Infinity);
  const prevNode = new Int32Array(V).fill(-1);
  const prevEdge = new Int32Array(V).fill(-1);
  const prevDir = new Int8Array(V);
  const used = new Uint8Array(V);
  best[vFrom] = 0;

  for (let step = 0; step < V; step++) {
    let u = -1,
      minD = Infinity;
    for (let i = 0; i < V; i++) {
      if (!used[i] && best[i] < minD) {
        minD = best[i];
        u = i;
      }
    }
    if (u < 0 || u === vTo) break;
    used[u] = 1;
    for (const inc of graph.nodes[u].edges) {
      const e = graph.edges[inc.edgeId];
      const v = inc.dir === 1 ? e.endNode : e.startNode;
      const bonus =
        preferPathId !== undefined &&
        e.pathId === preferPathId &&
        (preferDir === undefined || inc.dir === preferDir)
          ? -0.5
          : 0;
      const alt = best[u] + Math.max(0.01, e.length + bonus);
      if (alt < best[v]) {
        best[v] = alt;
        prevNode[v] = u;
        prevEdge[v] = inc.edgeId;
        prevDir[v] = inc.dir;
      }
    }
  }
  if (!Number.isFinite(best[vTo])) return null;
  const chain: { edgeId: number; dir: 1 | -1 }[] = [];
  let cur = vTo;
  while (cur !== vFrom && prevNode[cur] >= 0) {
    chain.push({
      edgeId: prevEdge[cur],
      dir: prevDir[cur] as 1 | -1,
    });
    cur = prevNode[cur];
  }
  return chain.reverse();
}

export function routeSegmentLength(
  graph: BaseGraph,
  r: RouteSegment,
): number {
  const seg = graph.parsedPaths[r.sourcePathId]?.[r.sourceSegmentId];
  if (!seg) return 0;
  const a = lengthAtT(seg, seg.lut, Math.min(r.fromT, r.toT));
  const b = lengthAtT(seg, seg.lut, Math.max(r.fromT, r.toT));
  return Math.max(0, b - a);
}
