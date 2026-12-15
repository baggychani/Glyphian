export function phase(time: number, index: number, lengths: number[]) {
  const distance = lengths.reduce((sum, v) => sum + v, 0) * time;
  const start = lengths.slice(0, index).reduce((sum, v) => sum + v, 0);
  const t = Math.min(1, Math.max(0, (distance - start) / lengths[index]));
  // Gentle entry and exit, with near-uniform travel in the middle.
  return ease(t);
}
function ease(t: number) {
  return t - (Math.sin(2 * Math.PI * t) * 0.65) / (2 * Math.PI);
}
export function adjacent(index: number, step: number, size: number) {
  return (index + step + size) % size;
}

// Phase boundaries are measured on the ink path. Invert the stroke easing
// once to place them on the same clock used by full-character playback.
export function timeAt(lengths: number[], stroke: number, distance: number) {
  const total = lengths.reduce((a, b) => a + b, 0);
  const offset = lengths.slice(0, stroke).reduce((a, b) => a + b, 0);
  let low = 0,
    high = 1;
  if (distance > 0 && distance < 1) {
    for (let i = 0; i < 32; i++) {
      const mid = (low + high) / 2;
      if (ease(mid) < distance) low = mid;
      else high = mid;
    }
    distance = (low + high) / 2;
  }
  return (offset + lengths[stroke] * distance) / total;
}
export function windowFor(
  lengths: number[],
  part: { stroke: number; from: number; to: number } | null,
) {
  return part
    ? {
        start: timeAt(lengths, part.stroke, part.from),
        end: timeAt(lengths, part.stroke, part.to),
      }
    : { start: 0, end: 1 };
}
