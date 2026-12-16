import type { XY, Score, Track, Stamp, GlyphDocument } from "./model";
import { windowFor, timeAt } from "./motion.ts";
import { motionProfile } from "./motionProfile.ts";
import { parseSvgPath, type PathSeg } from "./bezier.ts";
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
// Limit the start/end envelope on long strokes. At the edge of the
// envelope, inverse minimum jerk has slope 1 / jerk'(0.5) = 8/15.
// Matching that slope to the middle removes any jump in writing speed.
function strokeClock(length: number) {
  const edge = Math.min(0.5, 48 / length);
  const slope = 0.64 + 0.36 * (8 / 15);
  const duration = 2 * edge + (1 - 2 * edge) * slope;
  return (u: number) => {
    const x = Math.min(u, 1 - u);
    const time =
      x < edge
        ? 0.64 * x + 0.72 * edge * invJerk(x / (2 * edge))
        : edge + (x - edge) * slope;
    return u <= 0.5 ? time / duration : 1 - time / duration;
  };
}
export function score(
  track: Track,
  lines: XY[][],
  lengths: number[],
  recorded: boolean,
  geometry?: PathSeg[][],
): Score {
  const flights: NonNullable<Score["flights"]> = [];
  const ticks: Stamp[] = [],
    landmarks: Score["landmarks"] = [];
  let ms = 0;
  lines.forEach((line, s) => {
    const manual = (track.marks ?? []).filter((m) => m.stroke === s);
    const profile = motionProfile(
      geometry?.[s] ?? parseSvgPath(track.paths[s]),
      lengths[s],
      manual.map((m) => m.fraction),
    );
    const tempos = track.tempos.filter((t) => t.stroke === s).reverse();
    const boundaries = [...new Set(tempos.flatMap((t) => [t.from, t.to]))]
      .filter((u) => u > 0 && u < 1)
      .sort((a, b) => a - b);
    const tempo = (u: number) =>
      tempos.find((t) => t.from <= u && u < t.to)?.factor ?? 1;
    const add = (u: number, dt: number) => {
      ms += dt;
      ticks.push({ ms, at: timeAt(lengths, s, u) });
    };
    const matchedStroke = track.route?.strokes[s];
    const matchedTiming = recorded
      ? (track.editedTiming?.[s] ??
        (matchedStroke?.autoCompleted ? undefined : matchedStroke?.timing))
      : undefined;
    const raw = recorded && !track.route ? track.samples?.[s] : undefined;
    if (s) {
      const prev = lines[s - 1].at(-1)!;
      const prevMatched = track.route?.strokes[s - 1];
      let recordedLift: number | undefined;
      const prevEnd = track.editedTiming?.[s - 1]?.at(-1)?.time;
      if (
        recorded &&
        matchedTiming?.length &&
        prevEnd !== undefined &&
        matchedTiming[0].time > prevEnd
      ) {
        recordedLift = Math.min(
          900,
          Math.max(40, matchedTiming[0].time - prevEnd),
        );
      } else if (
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
    const events = [
      ...profile.turns.map((fraction) => ({
        stroke: s,
        fraction,
        kind: "turn",
      })),
      ...profile.loops.map((fraction) => ({
        stroke: s,
        fraction,
        kind: "loop",
      })),
      ...manual.map((m) => ({ ...m, kind: "manual" })),
    ];
    events.sort((a, b) => a.fraction - b.fraction);
    for (const event of events) landmarks.push(event);
    add(0, 0);
    // Split at user-defined tempo boundaries, even inside a sparse recorded
    // interval. A stationary sample still contributes its full dwell time.
    let boundary = 0,
      prevU = 0;
    const advance = (u: number, dt: number) => {
      let from = prevU;
      while (boundary < boundaries.length && boundaries[boundary] < u) {
        const cut = boundaries[boundary++];
        if (cut <= from) continue;
        add(cut, (dt * (cut - from)) / (u - prevU) / tempo(from));
        from = cut;
      }
      add(
        u,
        (from === prevU ? dt : (dt * (u - from)) / (u - prevU)) / tempo(from),
      );
      prevU = u;
    };
    if (matchedTiming && matchedTiming.length >= 2) {
      const totalDist = matchedTiming.at(-1)!.distance;
      const totalMs = matchedTiming.at(-1)!.time - matchedTiming[0].time;
      if (totalDist > 0 && totalMs > 0) {
        for (let i = 1; i < matchedTiming.length; i++) {
          const dt = Math.max(
            0,
            matchedTiming[i].time - matchedTiming[i - 1].time,
          );
          const uCur = matchedTiming[i].distance / totalDist;
          advance(uCur, dt);
        }
      } else advance(1, Math.max(90, totalMs));
      return;
    }
    if (raw) {
      const distances = [0];
      for (let i = 1; i < raw.length; i++)
        distances.push(distances[i - 1] + dist(raw[i], raw[i - 1]));
      const total = distances.at(-1)!;
      if (total > 0 && raw.at(-1)![2] > raw[0][2]) {
        for (let i = 1; i < raw.length; i++)
          advance(distances[i] / total, raw[i][2] - raw[i - 1][2]);
      } else advance(1, Math.max(90, raw.at(-1)![2] - raw[0][2]));
      return;
    }
    // One onset and one release per pen-down stroke. Neither an authored
    // phase nor a turn resets the minimum-jerk clock or its duration floor.
    const { weights } = profile;
    const positionTime = strokeClock(lengths[s]);
    let elapsed = 0,
      previous = 0;
    for (let i = 0; i < weights.length; i++) {
      const u = (i + 1) / weights.length;
      const eased = positionTime(u);
      weights[i] *= ((eased - previous) * lengths[s]) / 0.36;
      elapsed += weights[i];
      previous = eased;
    }
    const scale = Math.max(1, 95 / elapsed);
    for (let i = 0; i < weights.length; i++)
      advance((i + 1) / weights.length, weights[i] * scale);
  });
  return {
    ticks,
    flights,
    landmarks,
    model: "curvature-minimum-jerk-v3",
    mode:
      recorded &&
      (track.samples ||
        track.editedTiming?.some((row) => row.length) ||
        track.route?.strokes.some((st) => st.timing?.length))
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
