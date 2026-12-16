import type { Track } from "./model";
import {
  connection,
  dividePath,
  localEdit,
  reversePath,
} from "./editGeometry.ts";
type Timing = NonNullable<Track["editedTiming"]>[number];
type MapPosition = (u: number) => number;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const interior = (x: number) => Math.max(1e-7, Math.min(1 - 1e-7, x));
const unique = (list: number[]) => [...new Set(list)].sort((a, b) => a - b);
function timingOf(t: Track): Timing[] {
  if (t.editedTiming) return t.editedTiming.slice();
  return t.paths.map((_, i) => {
    const m = t.route?.strokes[i];
    if (t.route) {
      const row = m?.timing,
        total = row?.at(-1)?.distance;
      if (m?.autoCompleted || !row || !total) return [];
      return row.map((p) => ({
        time: p.time,
        distance: clamp(p.distance / total),
      }));
    }
    const samples = t.samples?.[i];
    if (!samples) return [];
    let distance = 0;
    const row = samples.map(([x, y, time], k) => {
      if (k)
        distance += Math.hypot(x - samples[k - 1][0], y - samples[k - 1][1]);
      return { time, distance };
    });
    return distance
      ? row.map((p) => ({ ...p, distance: p.distance / distance }))
      : [];
  });
}
function rematched(t: Track, rows: Timing[]): Partial<Track> {
  const has = rows.some((row) => row.length > 1);
  return {
    manual: true,
    route: undefined,
    samples: undefined,
    editedTiming: has ? rows : undefined,
    recorded: has && t.recorded,
  };
}
function cutTiming(row: Timing, f: number): Timing[] {
  if (!row.length) return [[], []];
  const right = row.find((p) => p.distance >= f) ?? row.at(-1)!;
  const left =
    row
      .slice()
      .reverse()
      .find((p) => p.distance < f) ?? row[0];
  const time =
    right.distance === left.distance
      ? right.time
      : left.time +
        ((right.time - left.time) * (f - left.distance)) /
          (right.distance - left.distance);
  return [
    [
      ...row
        .filter((p) => p.distance < f)
        .map((p) => ({ ...p, distance: p.distance / f })),
      { time, distance: 1 },
    ],
    [
      { time, distance: 0 },
      ...row
        .filter((p) => p.distance > f)
        .map((p) => ({ ...p, distance: clamp((p.distance - f) / (1 - f)) })),
    ],
  ];
}
function joinTiming(x: Timing, y: Timing, a: number, b: number): Timing {
  if (x.length < 2 || y.length < 2) return [];
  const offset = x.at(-1)!.time - y[0].time;
  const duration = x.at(-1)!.time - x[0].time + y.at(-1)!.time - y[0].time;
  const travel = b > a ? Math.max(1, (duration * (b - a)) / (1 - b + a)) : 0;
  return [
    ...x.map((p) => ({ ...p, distance: p.distance * a })),
    ...y.map((p) => ({
      time: p.time + offset + travel,
      distance: clamp(b + p.distance * (1 - b)),
    })),
  ];
}
function replace<T>(list: T[], s: number, n: number, ...entries: T[]) {
  const copy = list.slice();
  copy.splice(s, n, ...entries);
  return copy;
}
function reshape(
  t: Track,
  s: number,
  d: string,
  map: MapPosition,
  reverse: boolean,
): Partial<Track> {
  const timing = timingOf(t);
  const row = timing[s];
  timing[s] = reverse
    ? row
        .slice()
        .reverse()
        .map((p) => ({
          time: row[0].time + (row.at(-1)!.time - p.time),
          distance: map(p.distance),
        }))
    : row.map((p) => ({ ...p, distance: clamp(map(p.distance)) }));
  return {
    ...rematched(t, timing),
    paths: replace(t.paths, s, 1, d),
    phaseEnds: replace(
      t.phaseEnds,
      s,
      1,
      unique([...t.phaseEnds[s].slice(0, -1).map((x) => interior(map(x))), 1]),
    ),
    marks: t.marks?.map((m) =>
      m.stroke === s ? { ...m, fraction: interior(map(m.fraction)) } : m,
    ),
    tempos: t.tempos.map((m) =>
      m.stroke === s
        ? {
            ...m,
            from: clamp(map(reverse ? m.to : m.from)),
            to: clamp(map(reverse ? m.from : m.to)),
          }
        : m,
    ),
  };
}

export function reverseStroke(t: Track, s: number): Partial<Track> {
  const patch = reshape(t, s, reversePath(t.paths[s]), (v) => 1 - v, true);
  // A reversal has a well-defined inverse route. Retain the recorded source
  // and mirror its traversal and timing without modifying the input samples.
  if (t.route?.strokes[s]) {
    const old = t.route.strokes[s];
    const row = old.timing;
    const reversed = {
      ...old,
      segments: old.segments
        .slice()
        .reverse()
        .map((p) => ({
          ...p,
          fromT: p.toT,
          toT: p.fromT,
          reversed: !p.reversed,
        })),
      timing: row
        ?.slice()
        .reverse()
        .map((p) => ({
          time: row[0].time + (row.at(-1)!.time - p.time),
          distance: row.at(-1)!.distance - p.distance,
        })),
    };
    return {
      ...patch,
      route: { ...t.route, strokes: replace(t.route.strokes, s, 1, reversed) },
      editedTiming: undefined,
      samples: t.samples,
      recorded: t.recorded,
    };
  }
  return patch;
}
export function dragStroke(
  t: Track,
  s: number,
  edit: ReturnType<typeof localEdit>,
) {
  return reshape(t, s, edit.path, edit.map, false);
}
export function splitStroke(
  t: Track,
  s: number,
  f: number,
): Partial<Track> | undefined {
  const paths = dividePath(t.paths[s], f);
  if (!paths) return;
  const row = t.phaseEnds[s].slice(0, -1);
  const boundary = row.find((v) => Math.abs(v - f) < 1e-6);
  const joins = t.joinAfter.map((i) => (i < s ? i : i + 1));
  if (boundary === undefined) joins.push(s);
  const timing = timingOf(t);
  // An unassigned entry uses the normal automatic pen lift.
  const lifts: number[] = new Array(t.paths.length);
  t.lifts.forEach((ms, i) => {
    lifts[i >= s ? i + 1 : i] = ms;
  });
  return {
    ...rematched(t, replace(timing, s, 1, ...cutTiming(timing[s], f))),
    paths: replace(t.paths, s, 1, ...paths),
    phaseEnds: replace(
      t.phaseEnds,
      s,
      1,
      [...row.filter((v) => v < f && v !== boundary).map((v) => v / f), 1],
      [
        ...row
          .filter((v) => v > f && v !== boundary)
          .map((v) => (v - f) / (1 - f)),
        1,
      ],
    ),
    joinAfter: unique(joins),
    lifts,
    marks: t.marks?.map((m) =>
      m.stroke !== s
        ? { ...m, stroke: m.stroke + (m.stroke > s ? 1 : 0) }
        : m.fraction <= f
          ? { ...m, fraction: interior(m.fraction / f) }
          : { stroke: s + 1, fraction: interior((m.fraction - f) / (1 - f)) },
    ),
    tempos: t.tempos.flatMap((m) => {
      if (m.stroke !== s)
        return [{ ...m, stroke: m.stroke + (m.stroke > s ? 1 : 0) }];
      const items = [];
      if (m.from < f)
        items.push({ ...m, from: m.from / f, to: clamp(m.to / f) });
      if (m.to > f)
        items.push({
          ...m,
          stroke: s + 1,
          from: clamp((m.from - f) / (1 - f)),
          to: clamp((m.to - f) / (1 - f)),
        });
      return items;
    }),
  };
}

export function mergeStrokes(
  t: Track,
  s: number,
  link: NonNullable<ReturnType<typeof connection>>,
): Partial<Track> {
  const { path, a, b } = link;
  const index = (i: number) => (i > s ? i - 1 : i);
  const map = (i: number, u: number) =>
    i === s ? a * u : i === s + 1 ? b + (1 - b) * u : u;
  const timing = timingOf(t);
  const merged = [
    ...t.phaseEnds[s].slice(0, -1).map((v) => a * v),
    ...(t.joinAfter.includes(s) ? [] : [a]),
    ...t.phaseEnds[s + 1].slice(0, -1).map((v) => map(s + 1, v)),
    1,
  ];
  return {
    ...rematched(
      t,
      replace(timing, s, 2, joinTiming(timing[s], timing[s + 1], a, b)),
    ),
    paths: replace(t.paths, s, 2, path),
    phaseEnds: replace(t.phaseEnds, s, 2, unique(merged)),
    joinAfter: t.joinAfter.filter((i) => i !== s).map(index),
    lifts: replace(t.lifts, s, 1),
    marks: t.marks?.map((m) => ({
      stroke: index(m.stroke),
      fraction: interior(map(m.stroke, m.fraction)),
    })),
    tempos: t.tempos.map((m) => ({
      ...m,
      stroke: index(m.stroke),
      from: m.stroke === s + 1 && m.from === 0 ? a : map(m.stroke, m.from),
      to: map(m.stroke, m.to),
    })),
  };
}
