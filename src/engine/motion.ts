export function phase(time: number, index: number, lengths: number[]) {
  const distance = lengths.reduce((sum, v) => sum + v, 0) * time;
  const start = lengths.slice(0, index).reduce((sum, v) => sum + v, 0);
  const t = Math.min(1, Math.max(0, (distance - start) / lengths[index]));
  return t;
}
export function adjacent(index: number, step: number, size: number) {
  return (index + step + size) % size;
}

export function timeAt(lengths: number[], stroke: number, distance: number) {
  const total = lengths.reduce((a, b) => a + b, 0);
  const offset = lengths.slice(0, stroke).reduce((a, b) => a + b, 0);
  return (offset + lengths[stroke] * distance) / total;
}
export function windowFor(
  lengths: number[],
  part: {
    stroke: number;
    lastStroke?: number;
    from: number;
    to: number;
  } | null,
) {
  return part
    ? {
        start: timeAt(lengths, part.stroke, part.from),
        end: timeAt(lengths, part.lastStroke ?? part.stroke, part.to),
      }
    : { start: 0, end: 1 };
}
// Preserve the existing whole-letter slider while replaying the user's own
// timing. Between strokes the clock advances but the ink position stays put.
export function recordingClock(
  lines: number[][][],
  lengths: number[],
  first: number,
  last: number,
) {
  const ticks: { ms: number; position: number }[] = [];
  let ms = 0;
  for (let i = first; i <= last; i++) {
    const line = lines[i];
    const distance = [0];
    for (let j = 1; j < line.length; j++) {
      const a = line[j - 1],
        b = line[j];
      distance.push(distance[j - 1] + Math.hypot(a[0] - b[0], a[1] - b[1]));
    }
    const len = distance.at(-1)!;
    const duration = Math.max(90, line.at(-1)![2] - line[0][2]);
    ticks.push({ ms, position: timeAt(lengths, i, 0) });
    for (let j = 1; j < line.length - 1 && len > 0; j++) {
      ticks.push({
        ms: ms + line[j][2] - line[0][2],
        position: timeAt(lengths, i, distance[j] / len),
      });
    }
    ms += duration;
    ticks.push({ ms, position: timeAt(lengths, i, 1) });
    if (i < last) ms += lines[i + 1][0][2] - line.at(-1)![2];
  }
  function interpolate(
    n: number,
    axis: "ms" | "position",
    value: "ms" | "position",
  ) {
    let low = 0,
      high = ticks.length - 1;
    if (n <= ticks[0][axis]) return ticks[0][value];
    if (n >= ticks[high][axis]) return ticks[high][value];
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (ticks[mid][axis] <= n) low = mid;
      else high = mid;
    }
    const a = ticks[low],
      b = ticks[high];
    return (
      a[value] + ((b[value] - a[value]) * (n - a[axis])) / (b[axis] - a[axis])
    );
  }
  return {
    duration: ms,
    at: (t: number) => interpolate(t, "ms", "position"),
    seek: (pos: number) => interpolate(pos, "position", "ms"),
  };
}
