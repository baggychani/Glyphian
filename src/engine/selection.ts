// Ranges refer to fractions of each stroke's length, independent of playback time.
export type Slice = {
  stroke: number;
  lastStroke?: number;
  from: number;
  to: number;
  step: number;
};
export type Selection = Slice | null;
export function ranges(ends: number[][]): Slice[] {
  return ends.flatMap((row, stroke) =>
    row.map((to, i) => ({ stroke, from: row[i - 1] ?? 0, to, step: i + 1 })),
  );
}
// A diagram can teach two pen strokes in a single step.
export function teachingSteps(ends: number[][], joinAfter: number[]): Slice[] {
  const result: Slice[] = [];
  for (const part of ranges(ends)) {
    const prior = result.at(-1);
    if (prior && part.from === 0 && joinAfter.includes(part.stroke - 1)) {
      prior.lastStroke = part.stroke;
      prior.to = part.to;
    } else result.push(part);
  }
  return result;
}
export function wholeStroke(stroke: number): Slice {
  return { stroke, from: 0, to: 1, step: 0 };
}
export const speeds = [
  [0.35, "아주 느리게"],
  [0.65, "느리게"],
  [1, "기본 속도"],
] as const;
export function restoreSpeed(value: unknown) {
  return speeds.find(([rate]) => rate === value)?.[0] ?? speeds[1][0];
}
export const widths = [12, 18, 26];
export function nearestWeight(n: number = 18) {
  return widths.reduce(
    (a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a),
    18,
  );
}
export const defaults = {
  ink: "#20212c",
  weight: 18,
  fontWeight: 460,
  mode: "center" as "font" | "center",
  guides: true,
  ghost: false,
  pen: false,
  dots: false,
  loop: false,
  speed: speeds[1][0] as number,
};
export type Style = typeof defaults;
