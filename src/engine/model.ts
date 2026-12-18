import type { Recording } from "./ink";
export type LetterVariant = {
  id: string;
  label: string;
  paths: string[];
  phaseEnds: number[][];
  joinAfter: number[];
  previewBox?: string;
};
export type Letter = {
  char: string;
  name: string;
  code: string;
  family: string;
  group: number;
  previewBox: string;
  // Static SVG geometry has no implied pen order or teaching phases.
  staticPaths?: string[];
  paths: string[];
  phaseEnds: number[][];
  joinAfter: number[];
  variants?: LetterVariant[];
  evidence: string;
  page?: number;
  fsiPage?: number;
  wide?: boolean;
  doc?: GlyphDocument;
};
export type Script = {
  id: string;
  lang: string;
  label: string;
  fontId: string;
  tabs: string[];
  columns: number[];
  letters: Letter[];
  first: string;
};
export type XY = [number, number];
export type Outline = {
  id: string;
  name: string;
  version: string;
  weight: number;
  d: string;
  box: number[];
  baseline: number;
  unitsPerEm: number;
  glyphs: number[];
};
export type Segment = {
  stroke: number;
  from: number;
  to: number;
  factor: number;
};
export type RouteSegment = {
  sourcePathId: number;
  sourceSegmentId: number;
  fromT: number;
  toT: number;
  reversed: boolean;
};
export type UserStroke = {
  segments: RouteSegment[];
  startTime: number;
  endTime: number;
  rawStrokeIndex?: number;
  confidence?: number;
  autoCompleted?: boolean;
  timing?: {
    time: number;
    distance: number;
  }[];
};
export type MatchQuality = "good" | "partial" | "poor";
export type MatchedRoute = {
  strokes: UserStroke[];
  coverage: number;
  confidence: number;
  missing: RouteSegment[];
  autoCompletedCount: number;
  revisitedCount: number;
  jumpCount?: number;
  quality?: MatchQuality;
};
export type Track = {
  paths: string[];
  phaseEnds: number[][];
  joinAfter: number[];
  tempos: Segment[];
  lifts: number[];
  samples?: Recording;
  // Per-stroke progress after a manual edit has invalidated the geometric match.
  editedTiming?: { time: number; distance: number }[][];
  route?: MatchedRoute;
  manual?: boolean;
  recorded?: boolean;
  strength?: number;
  automatic?: boolean;
  marks?: { stroke: number; fraction: number }[];
};
export type Stamp = { ms: number; at: number };
export type Score = {
  flights?: { stroke: number; start: number; end: number; from: XY; to: XY }[];
  ticks: Stamp[];
  landmarks: { stroke: number; fraction: number; kind: string }[];
  mode: "natural" | "recorded";
  model: string;
};
export type Frame = { track: Track; name: string };
export type Revision = {
  history: Frame[];
  cursor: number;
  verified: boolean;
  source: string;
  notes: string;
  date: string;
};
export type Metadata = {
  verification: string;
  reference?: unknown;
  directionReference?: unknown;
  provenance?: unknown;
};
export type Region = { width: number; height: number; runs: number[][] };
export type StyleSpec = {
  ink: string;
  width: number;
  speed: number;
  mode: "font" | "center";
};
export type GlyphDocument = Metadata &
  Track & {
    format: "glyphian-v2";
    script: string;
    system: Omit<Script, "letters">;
    character: string;
    unicode: string;
    romanization: string;
    version: string;
    viewBox: number[];
    metrics: { guides: number[]; bounds: number[]; baseline: number };
    font: Outline;
    regions: Region;
    score: Score;
    style: StyleSpec;
    revision?: Revision;
    basePaths?: string[];
    originalPaths: string[];
    rawSamples?: Recording;
    guided: boolean;
    fit: {
      method: string;
      strength: number;
      coverage: number;
      normalization?: string;
      resolution?: number[];
    };
    lengths: number[];
  };
export function trackOf(l: Letter): Track {
  return {
    paths: l.paths,
    phaseEnds: l.phaseEnds,
    joinAfter: l.joinAfter,
    lifts: [],
    tempos: [],
  };
}
