import type {
  GlyphDocument,
  Letter,
  Script,
  Track,
  Outline,
  Revision,
  StyleSpec,
  XY,
} from "./model";
import { trackOf } from "./model.ts";
import type { Take } from "./ink";
import {
  autoPaths,
  fit,
  partition,
  skeleton,
  pathSamples,
  dist,
  type Graph,
} from "./shape.ts";
import { score, lengthOf } from "./score.ts";
import { parseSvgPath, sampleSegments } from "./bezier.ts";
import { matchHandwritingToBase } from "./strokeMatching.ts";
import { teachingSteps } from "./selection.ts";
import { timeAt } from "./motion.ts";
const graphs = new WeakMap<Outline, Graph>();
export function graphFor(font: Outline) {
  let g = graphs.get(font);
  if (!g) {
    g = skeleton(font);
    graphs.set(font, g);
  }
  return g;
}
const samples = (paths: string[]) => paths.map((d) => pathSamples(d));
export function automatic(font: Outline): Track {
  const paths = autoPaths(graphFor(font));
  return {
    paths,
    automatic: true,
    phaseEnds: paths.map(() => [1]),
    joinAfter: [],
    lifts: [],
    tempos: [],
    strength: 1,
  };
}
// Locate reference frame endings along the ordered input. A frame may span
// several pen contacts and a contact may contain several frames.
export function project(base: Track, lines: XY[][]) {
  const ref = samples(base.paths),
    lens = ref.map(lengthOf),
    lengths = lines.map(lengthOf);
  const ends = lines.map(() => [1]),
    joins = new Set(lines.slice(1).map((_, i) => i));
  const steps = teachingSteps(base.phaseEnds, base.joinAfter).slice(0, -1);
  let last = 0;
  steps.forEach((p, k) => {
    const s = p.lastStroke ?? p.stroke,
      goal = ref[s][Math.round((ref[s].length - 1) * p.to)],
      expected = timeAt(lens, s, p.to);
    let best = Infinity,
      idx = -1,
      u = 0,
      t = 0;
    lines.forEach((line, i) => {
      const a = timeAt(lengths, i, 0),
        b = timeAt(lengths, i, 1);
      line.forEach((pt, j) => {
        const f = j / (line.length - 1),
          at = a + (b - a) * f;
        if (at <= last + 0.012 || at >= 1 - 0.012 * (steps.length - k)) return;
        const cost = dist(pt, goal) + Math.abs(at - expected) * 280;
        if (cost < best) {
          best = cost;
          idx = i;
          u = f;
          t = at;
        }
      });
    });
    if (idx < 0) return;
    last = t;
    if (u < 0.035 && idx > 0) joins.delete(idx - 1);
    else if (u > 0.965 && idx < lines.length - 1) joins.delete(idx);
    else if (u > 0 && u < 1) ends[idx].splice(-1, 0, u);
  });
  return { phaseEnds: ends, joinAfter: [...joins] };
}
function motionFor(track: Track) {
  const geometry = track.paths.map((d, i) => parseSvgPath(d, i));
  const lines = geometry.map((parts) => sampleSegments(parts)),
    lengths = geometry.map((parts) =>
      Math.max(
        0.01,
        parts.reduce((sum, part) => sum + part.length, 0),
      ),
    );
  const motion = score(
    track,
    lines,
    lengths,
    track.recorded === true,
    geometry,
  );
  return { lines, lengths, motion };
}
export function rebuild(
  doc: GlyphDocument,
  track: Track,
  revision?: Revision,
  experimental = false,
): GlyphDocument {
  const { lines, lengths, motion } = motionFor(track);
  const { regions, coverage } = experimental
    ? partition(graphFor(doc.font), lines)
    : {
        regions: { width: 500, height: 400, runs: [] },
        coverage: track.route ? track.route.coverage : 0,
      };
  const method = !experimental
    ? track.route
      ? "stroke-order-transfer-v1"
      : "authored-svg"
    : track.automatic
      ? "skeleton-traversal-v1"
      : track.manual
        ? "manual"
        : "skeleton-dp-v1";
  return {
    ...doc,
    ...track,
    samples: track.samples,
    editedTiming: track.editedTiming,
    route: track.route,
    automatic: track.automatic,
    manual: track.manual,
    marks: track.marks,
    recorded: track.recorded,
    revision,
    regions,
    lengths,
    score: motion,
    fit: {
      ...doc.fit,
      method,
      resolution: [500, 400],
      normalization: !experimental
        ? track.route
          ? "bbox-viterbi"
          : "none"
        : track.manual
          ? "none"
          : "bounds",
      coverage,
      strength: experimental ? (track.strength ?? doc.fit.strength) : 0,
    },
  };
}
export function asTake(doc: GlyphDocument): Take {
  return {
    id: crypto.randomUUID(),
    script: doc.script,
    created: Date.now(),
    char: doc.character,
    paths: doc.paths,
    phaseEnds: doc.phaseEnds,
    joinAfter: doc.joinAfter,
    samples: doc.rawSamples ?? doc.samples,
    document: doc,
    guided: doc.guided,
  };
}
export function trackFrom(doc: GlyphDocument): Track {
  const {
    paths,
    phaseEnds,
    joinAfter,
    tempos,
    lifts,
    samples,
    editedTiming,
    route,
    manual,
    recorded,
    strength,
    marks,
    automatic,
  } = doc;
  return {
    paths,
    phaseEnds,
    joinAfter,
    tempos,
    lifts,
    samples,
    editedTiming,
    route,
    manual,
    recorded,
    strength,
    marks,
    automatic,
  };
}
export function inputPhases(l: Letter, paths: string[]) {
  if (l.paths.length && l.phaseEnds.length)
    return project(trackOf(l), samples(paths));
  const track: Track = {
    paths,
    lifts: [],
    tempos: [],
    phaseEnds: [],
    joinAfter: [],
  };
  const { lines, motion } = motionFor(track);
  const marks = motion.landmarks;
  return {
    phaseEnds: lines.map((_, i) => [
      ...marks
        .filter(
          (m) =>
            m.stroke === i &&
            m.kind !== "lift" &&
            m.fraction > 0.12 &&
            m.fraction < 0.88,
        )
        .map((m) => m.fraction)
        .sort((a, b) => a - b)
        .filter((f, j, a) => !j || f - a[j - 1] > 0.15)
        .slice(0, 3),
      1,
    ]),
    joinAfter: [],
  };
}
export function prepare(
  script: Script,
  l: Letter,
  font: Outline,
  style: StyleSpec,
  take?: Take,
) {
  return compose(script, l, font, { ...style, mode: "center" }, take, false);
}
// Retained for font-matching research, deliberately isolated from studio playback.
export function prepareFont(
  script: Script,
  l: Letter,
  font: Outline,
  style: StyleSpec,
  take?: Take,
) {
  return compose(script, l, font, style, take, true);
}
function compose(
  script: Script,
  l: Letter,
  font: Outline,
  style: StyleSpec,
  take: Take | undefined,
  experimental: boolean,
): GlyphDocument {
  const prior = take?.document;
  const personal = !!take?.samples && !take.metadata;
  const base = trackOf(l);
  let track: Track;
  if (!experimental) {
    if (prior) {
      // Never overwrite edited or imported versions.
      // Re-match legacy unedited personal recordings against base SVG in memory.
      const legacyPersonal =
        !prior.revision &&
        !prior.route &&
        prior.version === "handwriting" &&
        l.paths.length > 0 &&
        (prior.rawSamples?.length || prior.samples?.length);
      if (legacyPersonal) {
        const rawRec = prior.rawSamples ?? prior.samples!;
        const matched = matchHandwritingToBase(
          l.paths,
          rawRec,
          l.phaseEnds,
          l.joinAfter,
        );
        return rebuild(
          {
            ...prior,
            basePaths: l.paths,
            rawSamples: rawRec,
            guided: false,
            style: { ...prior.style, mode: "center" },
          },
          {
            ...trackFrom(prior),
            paths: matched.paths,
            phaseEnds: matched.phaseEnds,
            joinAfter: matched.joinAfter,
            route: matched.route,
            samples: rawRec,
            recorded: false,
            automatic: false,
            manual: true,
          },
        );
      }
      const recover =
        !prior.revision &&
        prior.fit.method !== "authored-svg" &&
        prior.fit.method !== "stroke-order-transfer-v1" &&
        prior.originalPaths.length === prior.paths.length;
      if (!recover) {
        // Upgrade only auto-generated v2 timing in the Studio's working copy.
        // Keep recorded timing, stored files and SDK playback untouched.
        const style = { ...prior.style, mode: "center" as const };
        if (
          prior.score.model === "curvature-minimum-jerk-v2" &&
          prior.score.mode === "natural" &&
          !prior.recorded
        ) {
          const { lengths, motion } = motionFor(trackFrom(prior));
          return { ...prior, style, lengths, score: motion };
        }
        return { ...prior, style };
      }
      const paths = prior.originalPaths;
      const boundaries =
        prior.version === "handwriting"
          ? inputPhases(l, paths)
          : { phaseEnds: prior.phaseEnds, joinAfter: prior.joinAfter };
      return rebuild(
        { ...prior, guided: false, style: { ...prior.style, mode: "center" } },
        {
          ...trackFrom(prior),
          paths,
          ...boundaries,
          automatic: false,
          manual: true,
        },
      );
    }
    if (personal && take?.samples?.length && l.paths.length) {
      const matched = matchHandwritingToBase(
        l.paths,
        take.samples,
        l.phaseEnds,
        l.joinAfter,
      );
      track = {
        ...base,
        paths: matched.paths,
        phaseEnds: matched.phaseEnds,
        joinAfter: matched.joinAfter,
        route: matched.route,
        samples: take.samples,
        recorded: false,
        manual: true,
      };
    } else {
      track = take
        ? {
            ...base,
            paths: take.paths,
            phaseEnds: take.phaseEnds,
            joinAfter: take.joinAfter,
            samples: take.samples,
            recorded: !!take.samples,
            manual: true,
          }
        : base;
      if (personal && take?.manual === undefined)
        Object.assign(track, inputPhases(l, track.paths));
    }
  } else {
    if (
      prior &&
      prior.font.d === font.d &&
      prior.font.id === font.id &&
      prior.regions.runs.length
    )
      return prior;
    const g = graphFor(font),
      phases = l.phaseEnds.map((row) => row.slice());
    const reference = l.paths.length
      ? { ...base, phaseEnds: phases, paths: fit(l.paths, g, 1, true, phases) }
      : automatic(font);
    track = prior
      ? { ...trackFrom(prior), paths: fit(prior.paths, g) }
      : take
        ? {
            ...base,
            paths: fit(take.paths, g),
            phaseEnds: take.phaseEnds,
            joinAfter: take.joinAfter,
            samples: take.samples,
            recorded: !!take.samples,
          }
        : reference;
    if (personal && !prior && l.paths.length)
      Object.assign(track, project(reference, samples(track.paths)));
    if (!l.paths.length && !prior && !take?.metadata)
      Object.assign(track, inputPhases(l, track.paths));
  }
  const { letters: _, ...system } = script;
  const metadata =
    take?.metadata ??
    (take
      ? {
          verification: "personal",
          provenance: { type: "handwriting", created: take.created },
        }
      : l.evidence === "authored"
        ? {
            verification: "draft",
            reference: { title: "Glyphian", scope: "authored SVG" },
          }
        : l.evidence === "catalog" || l.evidence === "auto"
          ? {
              verification:
                l.evidence === "catalog" ? "unlisted-order" : "inferred-order",
              reference: {
                title: l.staticPaths ? "Glyphian SVG" : font.name,
                scope: "shape only",
              },
            }
          : {
              verification:
                l.evidence === "shape-only" ? "inferred-order" : "draft",
              reference: l.fsiPage
                ? {
                    title: "Sinhala: Basic Course, Module 1",
                    pdfPage: l.fsiPage,
                  }
                : l.evidence === "shape-only"
                  ? {
                      title: "NIE character chart",
                      scope: "shape only",
                      pdfPage: 119,
                    }
                  : {
                      title: "Hela Nomad",
                      scope: "direction reference",
                      code: l.code,
                    },
              directionReference: l.page
                ? { title: "Akuru Nuwana 2", printedPage: l.page }
                : undefined,
            });
  const doc = {
    format: "glyphian-v2",
    script: script.id,
    system,
    character: l.char,
    unicode: l.code,
    romanization: l.name,
    version: take ? (personal ? "handwriting" : "imported") : "default",
    viewBox: [0, 0, 500, 400],
    basePaths: l.paths.length ? l.paths : undefined,
    originalPaths: take?.paths ?? (l.paths.length ? l.paths : base.paths),
    rawSamples: take?.samples,
    guided: experimental && !track.manual,
    style,
    fit: {
      method: track.manual ? "manual" : "skeleton-dp-v1",
      strength: track.manual ? 0 : 1,
      coverage: 0,
    },
    ...metadata,
    ...prior,
    font,
    metrics: {
      guides: [0, 100, 150, 300, 400],
      bounds: font.box,
      baseline: font.baseline,
    },
  } as GlyphDocument;
  if (prior) {
    doc.verification = "draft";
    doc.provenance = {
      parent: prior.provenance,
      verification: prior.verification,
      sourceFont: prior.font.id,
      revision: prior.revision,
    };
  }
  return rebuild(doc, track, undefined, experimental);
}
