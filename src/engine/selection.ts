// Ranges refer to fractions of each stroke's length, independent of playback time.
export type Slice = { stroke: number; from: number; to: number; step: number };
export type Selection = Slice | null;
export function ranges(ends: number[][]): Slice[] {
  return ends.flatMap((row, stroke) =>
    row.map((to, i) => ({ stroke, from: row[i - 1] ?? 0, to, step: i + 1 })),
  );
}
export function wholeStroke(stroke: number): Slice {
  return { stroke, from: 0, to: 1, step: 0 };
}
export function playbackDuration(paths: number, part: Selection) {
  if (!part) return paths === 1 ? 2 : 3;
  return Math.max(0.56, (part.to - part.from) * (paths === 1 ? 2 : 1.5));
}
export const speeds = [
  [0.35, "아주 느리게"],
  [0.65, "느리게"],
  [1, "기본 속도"],
] as const;
export function restoreSpeed(value: unknown) {
  return speeds.find(([rate]) => rate === value)?.[0] ?? speeds[1][0];
}
export const defaults = {
  ink: "#20212c",
  weight: 18,
  guides: true,
  ghost: false,
  dots: false,
  loop: false,
  speed: speeds[1][0] as number,
};
export type Style = typeof defaults;
