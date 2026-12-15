import type { XY, Score, Track, Stamp, GlyphDocument } from "./model";
import { windowFor, timeAt } from "./motion.ts";
import type { Selection } from "./selection";
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lengthOf = (line: XY[]) =>
  Math.max(
    0.01,
    line.reduce((s, p, i) => s + (i ? dist(p, line[i - 1]) : 0), 0),
  );
export const jerk = (t: number) => t ** 3 * (10 - 15 * t + 6 * t * t);
function invJerk(v: number) {
  if (v <= 0 || v >= 1) return v;
  let lo = 0,
    hi = 1;
  for (let k = 0; k < 16; k++) {
    const t = (lo + hi) / 2;
    if (jerk(t) < v) lo = t;
    else hi = t;
  }
  return (lo + hi) / 2;
}
export function score(
  track: Track,
  lines: XY[][],
  lengths: number[],
  recorded: boolean,
): Score {
  const flights: NonNullable<Score["flights"]> = [];
  const ticks: Stamp[] = [],
    landmarks: Score["landmarks"] = [];
  let ms = 0;
  lines.forEach((line, s) => {
    const n = line.length - 1;
    const point = (i: number) => line[Math.min(n, Math.max(0, i))];
    const angle = (i: number) =>
      Math.atan2(
        point(i + 3)[1] - point(i - 3)[1],
        point(i + 3)[0] - point(i - 3)[0],
      );
    const turns = line.map((_, i) =>
      Math.acos(
        Math.max(-1, Math.min(1, Math.cos(angle(i + 3) - angle(i - 3)))),
      ),
    );
    const stops = [0];
    let rotation = 0;
    for (let i = 1; i < n; i++) {
      const delta = angle(i) - angle(i - 1);
      rotation += Math.atan2(Math.sin(delta), Math.cos(delta));
      if (Math.abs(rotation) > Math.PI * 1.8) {
        landmarks.push({ stroke: s, fraction: i / n, kind: "loop" });
        rotation = 0;
      }
      if (
        i - stops.at(-1)! >= 8 &&
        i < n - 6 &&
        // A regular loop has sustained curvature. Split only at a distinct peak.
        turns[i] > 0.87 &&
        turns[i] >
          0.24 + (turns[Math.max(0, i - 6)] + turns[Math.min(n, i + 6)]) / 2 &&
        turns[i] === Math.max(...turns.slice(i - 5, i + 6))
      ) {
        stops.push(i);
        landmarks.push({ stroke: s, fraction: i / n, kind: "turn" });
        rotation = 0;
      }
    }
    for (const mark of track.marks ?? [])
      if (mark.stroke === s) {
        const cut = Math.round(mark.fraction * n);
        if (cut > 0 && cut < n && !stops.includes(cut)) stops.push(cut);
        landmarks.push({ ...mark, kind: "manual" });
      }
    stops.sort((a, b) => a - b);
    stops.push(n);
    const tempo = (u: number) =>
      track.tempos
        .slice()
        .reverse()
        .find((t) => t.stroke === s && t.from <= u && u < t.to)?.factor ?? 1;
    const add = (u: number, dt: number) => {
      ms += dt;
      ticks.push({ ms, at: timeAt(lengths, s, u) });
    };
    const matchedStroke = track.route?.strokes[s];
    const matchedTiming =
      recorded && matchedStroke && !matchedStroke.autoCompleted
        ? matchedStroke.timing
        : undefined;
    const raw =
      recorded && !track.route ? track.samples?.[s] : undefined;
    if (s) {
      const prev = lines[s - 1].at(-1)!;
      const prevMatched = track.route?.strokes[s - 1];
      let recordedLift: number | undefined;
      if (
        recorded &&
        matchedStroke &&
        prevMatched &&
        !matchedStroke.autoCompleted &&
        !prevMatched.autoCompleted &&
        matchedStroke.startTime >= prevMatched.endTime
      ) {
        recordedLift = Math.min(
          900,
          Math.max(40, matchedStroke.startTime - prevMatched.endTime),
        );
      } else if (raw && track.samples?.[s - 1]) {
        recordedLift = Math.min(
          900,
          Math.max(40, raw[0][2] - track.samples[s - 1].at(-1)![2]),
        );
      }
      const lift =
        track.lifts[s - 1] ??
        (recordedLift !== undefined
          ? recordedLift
          : 75 + dist(prev, line[0]) * 0.63);
      flights.push({
        stroke: s - 1,
        start: ms,
        end: ms + Math.max(0, lift),
        from: prev,
        to: line[0],
      });
      ms += Math.max(0, lift);
      landmarks.push({ stroke: s - 1, fraction: 1, kind: "lift" });
    }
    add(0, 0);
    if (matchedTiming && matchedTiming.length >= 2) {
      const totalDist = matchedTiming.at(-1)!.distance;
      const totalMs = matchedTiming.at(-1)!.time - matchedTiming[0].time;
      if (totalDist > 0 && totalMs > 0) {
        for (let i = 1; i < matchedTiming.length; i++) {
          const dt = Math.max(0, matchedTiming[i].time - matchedTiming[i - 1].time);
          const uPrev = matchedTiming[i - 1].distance / totalDist;
          const uCur = matchedTiming[i].distance / totalDist;
          add(uCur, dt / tempo(uPrev));
        }
        if (matchedTiming.at(-1)!.distance < totalDist) add(1, 0);
      } else add(1, Math.max(90, totalMs) / tempo(0));
      return;
    }
    if (raw) {
      const distances = [0];
      for (let i = 1; i < raw.length; i++)
        distances.push(distances[i - 1] + dist(raw[i], raw[i - 1]));
      const total = distances.at(-1)!;
      if (total > 0 && raw.at(-1)![2] > raw[0][2]) {
        for (let i = 1; i < raw.length; i++)
          add(
            distances[i] / total,
            (raw[i][2] - raw[i - 1][2]) / tempo(distances[i - 1] / total),
          );
      } else add(1, Math.max(90, raw.at(-1)![2] - raw[0][2]) / tempo(0));
      return;
    }
    // Curvature power law and minimum-jerk onset/settling within each submovement.
    for (let k = 1; k < stops.length; k++) {
      const a = stops[k - 1],
        b = stops[k],
        len = (lengths[s] * (b - a)) / n;
      const base = Math.max(95, len / 0.36);
      let prev = 0;
      for (let i = a + 1; i <= b; i++) {
        const u = (i - a) / (b - a);
        const v = 0.64 * u + 0.36 * invJerk(u);
        const local = turns.slice(Math.max(i - 3, 0), i + 3);
        // Regularized two-thirds power law: tangential speed proportional to curvature^(-1/3).
        const curvature =
          local.reduce((x, y) => x + y, 0) /
          local.length /
          Math.max(1, (6 * lengths[s]) / n);
        add(
          i / n,
          (base * (v - prev) * Math.cbrt(1 + 25 * curvature)) /
            tempo((i - 0.5) / n),
        );
        prev = v;
      }
    }
  });
  return {
    ticks,
    flights,
    landmarks,
    model: "curvature-minimum-jerk-v2",
    mode:
      recorded &&
      (track.samples || track.route?.strokes.some((st) => st.timing?.length))
        ? "recorded"
        : "natural",
  };
}
export function clock(doc: GlyphDocument, selection: Selection) {
  const { start, end } = windowFor(doc.lengths, selection),
    ticks = doc.score.ticks;
  function lookup(x: number, key: "ms" | "at", last = true) {
    const out = key === "ms" ? "at" : "ms";
    let lo = -1,
      hi = ticks.length;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (last ? ticks[mid][key] <= x : ticks[mid][key] < x) lo = mid;
      else hi = mid;
    }
    if (lo < 0) return ticks[0][out];
    if (hi >= ticks.length) return ticks.at(-1)![out];
    const a = ticks[lo],
      b = ticks[hi];
    return a[out] + ((b[out] - a[out]) * (x - a[key])) / (b[key] - a[key]);
  }
  const offset = start === 0 ? 0 : lookup(start, "at"),
    duration =
      (end === 1 ? ticks.at(-1)!.ms : lookup(end, "at", false)) - offset;
  return {
    start,
    end,
    duration,
    offset,
    at: (t: number) =>
      t >= duration ? end : t <= 0 ? start : lookup(t + offset, "ms"),
    seek: (at: number) =>
      at <= start ? 0 : at >= end ? duration : lookup(at, "at") - offset,
  };
}
