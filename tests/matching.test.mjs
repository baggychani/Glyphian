import test from "node:test";
import assert from "node:assert/strict";
import { letters } from "../src/data/sinhala.ts";
import { latinPaths } from "../src/data/latin.ts";
import {
  evalSeg,
  parseSvgPath,
  pathTotalLength,
  samplePathPoints,
  serializeSegments,
  subdivideSeg,
} from "../src/engine/bezier.ts";
import { buildBaseGraph } from "../src/engine/route.ts";
import { matchHandwritingToBase } from "../src/engine/strokeMatching.ts";
import { prepare } from "../src/engine/document.ts";
import { loadFile } from "../src/engine/files.ts";
import { inkPath } from "../src/engine/ink.ts";

const sinhalaOf = (ch) => letters.find((l) => l.char === ch);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function hausdorff(pathsA, pathsB) {
  const ptsA = pathsA.flatMap((d) => samplePathPoints(d, 4));
  const ptsB = pathsB.flatMap((d) => samplePathPoints(d, 4));
  const oneWay = (src, dst) => {
    let worst = 0;
    for (const p of src) {
      let best = Infinity;
      for (const q of dst) {
        const d = dist(p, q);
        if (d < best) best = d;
      }
      if (best > worst) worst = best;
    }
    return worst;
  };
  return Math.max(oneWay(ptsA, ptsB), oneWay(ptsB, ptsA));
}

function makeRecording(polylines, { startMs = 0, stepMs = 12, gapMs = 220 } = {}) {
  let t = startMs;
  return polylines.map((line, si) => {
    if (si > 0) t += gapMs;
    return line.map(([x, y], i) => {
      if (i > 0) t += stepMs;
      return [x, y, t];
    });
  });
}

function distort(line, { dx = 0, dy = 0, sx = 1, sy = 1, wobble = 0 } = {}) {
  return line.map(([x, y], i) => [
    250 + (x - 250) * sx + dx + wobble * Math.sin(i * 0.7),
    200 + (y - 200) * sy + dy + wobble * Math.cos(i * 0.55),
  ]);
}

test("De Casteljau subdivision and reversal preserve exact cubic Bézier geometry", () => {
  const seg = parseSvgPath("M 151 216 C 151 307 270 332 333 249")[0];
  const left = subdivideSeg(seg, 0, 0.37, false);
  const right = subdivideSeg(seg, 0.37, 1, false);
  const rev = subdivideSeg(seg, 1, 0, true);

  for (let i = 0; i <= 20; i++) {
    const u = i / 20;
    const pOrigL = evalSeg(seg, u * 0.37);
    const pSubL = evalSeg(left, u);
    assert.ok(dist(pOrigL, pSubL) < 1e-6);

    const pOrigR = evalSeg(seg, 0.37 + u * 0.63);
    const pSubR = evalSeg(right, u);
    assert.ok(dist(pOrigR, pSubR) < 1e-6);

    const pOrigRev = evalSeg(seg, 1 - u);
    const pRev = evalSeg(rev, u);
    assert.ok(dist(pOrigRev, pRev) < 1e-6);
  }

  // Disconnected serialization must emit M, never synthesize an L bridge
  const s1 = parseSvgPath("M 100 100 L 150 100")[0];
  const s2 = parseSvgPath("M 300 200 L 350 200")[0];
  const d = serializeSegments([s1, s2]);
  assert.equal((d.match(/\bM\b/g) ?? []).length, 2);
  assert.equal(pathTotalLength(d), 100);
});

test("1 & 2. Sinhala අ: base order and wobbly shifted/scaled handwriting reproduce exact base SVG", () => {
  const letter = sinhalaOf("අ");
  const basePts = letter.paths.map((d) => samplePathPoints(d, 5));

  // Case 1: identical order
  const same = matchHandwritingToBase(
    letter.paths,
    makeRecording(basePts),
    letter.phaseEnds,
    letter.joinAfter,
  );
  assert.equal(same.paths.length, 2);
  assert.ok(same.route.coverage > 0.96, `coverage=${same.route.coverage}`);
  assert.ok(
    hausdorff(same.paths, letter.paths) < 2.5,
    `hausdorff=${hausdorff(same.paths, letter.paths)}`,
  );

  // Case 2: deliberately wobbly, shrunk, shifted handwriting
  const messy = basePts.map((line) =>
    distort(line, { dx: -52, dy: 28, sx: 0.72, sy: 0.82, wobble: 6 }),
  );
  const transferred = matchHandwritingToBase(
    letter.paths,
    makeRecording(messy),
    letter.phaseEnds,
    letter.joinAfter,
  );
  assert.equal(transferred.paths.length, 2);
  assert.equal(transferred.route.autoCompletedCount, 0);
  assert.ok(
    hausdorff(transferred.paths, letter.paths) < 3.5,
    `messy hausdorff=${hausdorff(transferred.paths, letter.paths)}`,
  );
});

test("3. Reversed direction: Sinhala ග written backwards reverses playback direction while keeping exact shape", () => {
  const letter = sinhalaOf("ග");
  const pts = samplePathPoints(letter.paths[0], 5).reverse();
  const res = matchHandwritingToBase(
    letter.paths,
    makeRecording([pts]),
    letter.phaseEnds,
    letter.joinAfter,
  );
  assert.ok(res.route.coverage > 0.96);
  assert.ok(hausdorff(res.paths, letter.paths) < 2.5);
  // Start of matched path must match the END of the base path!
  const basePts = samplePathPoints(letter.paths[0], 5);
  const outPts = samplePathPoints(res.paths[0], 5);
  assert.ok(
    dist(outPts[0], basePts.at(-1)) < 6,
    `expected start near base end: ${outPts[0]} vs ${basePts.at(-1)}`,
  );
  assert.ok(dist(outPts.at(-1), basePts[0]) < 6);
});

test("4. Reordered strokes: Sinhala අ drawn stroke 2 first then stroke 1 swaps order with identical shape", () => {
  const letter = sinhalaOf("අ");
  const s0 = samplePathPoints(letter.paths[0], 5);
  const s1 = samplePathPoints(letter.paths[1], 5);
  const res = matchHandwritingToBase(
    letter.paths,
    makeRecording([s1, s0]),
    letter.phaseEnds,
    letter.joinAfter,
  );
  assert.equal(res.paths.length, 2);
  assert.ok(hausdorff(res.paths, letter.paths) < 2.5);
  // First matched stroke must correspond to base path 1 (vertical stem at x=303)
  assert.equal(res.route.strokes[0].segments[0].sourcePathId, 1);
  assert.equal(res.route.strokes[1].segments[0].sourcePathId, 0);
});

test("5. Splitting one base stroke into two user strokes preserves exact shape without seam gaps", () => {
  const letter = sinhalaOf("ග");
  const pts = samplePathPoints(letter.paths[0], 5);
  const mid = Math.floor(pts.length * 0.52);
  const part1 = pts.slice(0, mid);
  const part2 = pts.slice(mid);
  const res = matchHandwritingToBase(
    letter.paths,
    makeRecording([part1, part2]),
    letter.phaseEnds,
    letter.joinAfter,
  );
  assert.equal(res.paths.length, 2);
  assert.equal(res.route.autoCompletedCount, 0);
  assert.ok(hausdorff(res.paths, letter.paths) < 2.5);
});

test("6. Merging multiple base paths into one continuous user stroke creates no synthetic bridge line", () => {
  // Part A: Sinhala ස (2 connected base paths written as 1 continuous user stroke)
  const sa = sinhalaOf("ස");
  const saOne = [
    ...samplePathPoints(sa.paths[0], 5),
    ...samplePathPoints(sa.paths[1], 5),
  ];
  const resSa = matchHandwritingToBase(
    sa.paths,
    makeRecording([saOne]),
    sa.phaseEnds,
    sa.joinAfter,
  );
  assert.equal(resSa.paths.length, 1);
  assert.ok(
    hausdorff(resSa.paths, sa.paths) < 2.5,
    `ස hausdorff=${hausdorff(resSa.paths, sa.paths)}`,
  );

  // Part B: Sinhala ආ (disconnected right vowel curve bridged from stroke 1 without pen lift)
  const aa = sinhalaOf("ආ");
  const p0 = samplePathPoints(aa.paths[0], 5);
  const p1 = samplePathPoints(aa.paths[1], 5);
  const p2 = samplePathPoints(aa.paths[2], 5);
  const resAa = matchHandwritingToBase(
    aa.paths,
    makeRecording([p0, [...p1, ...p2]]),
    aa.phaseEnds,
    aa.joinAfter,
  );
  assert.ok(
    hausdorff(resAa.paths, aa.paths) < 3.0,
    `ආ hausdorff=${hausdorff(resAa.paths, aa.paths)}`,
  );
  // Disconnected bridged strokes split into strictly sequential single-M paths
  // (never multi-M in one path, which would draw two lines simultaneously, and never a fake L bridge)
  for (const d of resAa.paths) {
    assert.equal(
      (d.match(/\bM\b/g) ?? []).length,
      1,
      `every emitted stroke must have strictly one M subpath: ${d}`,
    );
  }
  assert.ok(resAa.paths.length >= 3);
});

test("7. Closed loop from arbitrary starting point & opposite direction (Latin O)", () => {
  const basePaths = latinPaths("O").paths;
  const pts = samplePathPoints(basePaths[0], 5);
  // Start at bottom of O (halfway) and go in reverse (CW instead of CCW)
  const rev = pts.slice().reverse();
  const shift = Math.floor(rev.length / 2);
  const rotated = [...rev.slice(shift), ...rev.slice(1, shift + 1)];
  const res = matchHandwritingToBase(basePaths, makeRecording([rotated]));
  assert.equal(res.route.autoCompletedCount, 0);
  assert.ok(
    hausdorff(res.paths, basePaths) < 2.5,
    `O hausdorff=${hausdorff(res.paths, basePaths)}`,
  );
  const outPts = samplePathPoints(res.paths[0], 5);
  assert.ok(
    dist(outPts[0], rotated[0]) < 12,
    `expected O to start near bottom: ${outPts[0]} vs ${rotated[0]}`,
  );
});

test("8. Loops & self-intersections: Sinhala ඛ and ප stay on the right branch with canonical overlap handling", () => {
  for (const ch of ["ඛ", "ප", "ල", "ක", "ඊ"]) {
    const letter = sinhalaOf(ch);
    const graph = buildBaseGraph(letter.paths);
    assert.ok(graph.edges.length > 0, ch);
    const rec = makeRecording(
      letter.paths.map((d) =>
        distort(samplePathPoints(d, 5), { dx: 12, dy: -8, wobble: 3 }),
      ),
    );
    const res = matchHandwritingToBase(
      letter.paths,
      rec,
      letter.phaseEnds,
      letter.joinAfter,
    );
    assert.ok(
      res.route.coverage > 0.94,
      `${ch} coverage=${res.route.coverage}`,
    );
    assert.ok(
      hausdorff(res.paths, letter.paths) < 3.5,
      `${ch} hausdorff=${hausdorff(res.paths, letter.paths)}`,
    );
    if (ch === "ඛ") {
      assert.equal(res.paths.length, 1, "ඛ must not emit duplicate loop stub");
      assert.equal(res.route.autoCompletedCount, 0);
    }
  }
});

test("9. Missing stroke is explicitly diagnosed and auto-completed so final shape stays 100% identical", () => {
  const letter = sinhalaOf("අ");
  // User draws ONLY stroke 0 and omits stroke 1
  const s0 = samplePathPoints(letter.paths[0], 5);
  const res = matchHandwritingToBase(
    letter.paths,
    makeRecording([s0]),
    letter.phaseEnds,
    letter.joinAfter,
  );
  assert.ok(res.route.missing.length > 0);
  assert.ok(res.route.autoCompletedCount >= 1);
  assert.ok(res.route.strokes.some((st) => st.autoCompleted));
  assert.ok(res.route.strokes.some((st) => !st.autoCompleted));
  assert.ok(
    hausdorff(res.paths, letter.paths) < 2.5,
    `auto-completed hausdorff=${hausdorff(res.paths, letter.paths)}`,
  );
});

test("10. Full prepare() pipeline and glyphian-v2 JSON round-trip preserve matched Bézier paths and rawSamples", () => {
  const letter = sinhalaOf("අ");
  const script = {
    id: "Sinhala",
    lang: "si",
    label: "싱할라 문자",
    fontId: "noto-si",
    tabs: ["모음", "자음"],
    columns: [4, 6],
    first: "ග",
    letters: [letter],
  };
  const fakeFont = {
    id: "noto-si",
    name: "Noto Sans Sinhala",
    version: "1",
    weight: 460,
    d: "M 100 100 L 400 100 L 400 300 L 100 300 Z",
    box: [100, 100, 300, 200],
    baseline: 300,
    unitsPerEm: 1000,
    glyphs: [1],
  };
  const rawRec = makeRecording([
    samplePathPoints(letter.paths[1], 5),
    samplePathPoints(letter.paths[0], 5),
  ]);
  const take = {
    id: "test-take",
    char: letter.char,
    created: 1700000000000,
    paths: rawRec.map((l) => inkPath(l)),
    phaseEnds: [[1], [1]],
    joinAfter: [],
    samples: rawRec,
    manual: true,
    guided: false,
  };
  const doc = prepare(
    script,
    letter,
    fakeFont,
    { ink: "#20212c", width: 18, speed: 0.65, mode: "center" },
    take,
  );
  assert.equal(doc.fit.method, "stroke-order-transfer-v1");
  assert.equal(doc.recorded, false); // Motion Engine default
  assert.equal(doc.score.mode, "natural");
  assert.ok(doc.rawSamples?.length === 2);
  assert.ok(doc.route?.strokes.length === 2);
  assert.equal(doc.route.strokes[0].segments[0].sourcePathId, 1);
  assert.ok(hausdorff(doc.paths, letter.paths) < 2.5);

  // Round-trip through JSON export/import validator
  const reimported = loadFile(JSON.stringify(doc), [letter.char]);
  assert.deepEqual(reimported.paths, doc.paths);
  assert.deepEqual(reimported.document.route, doc.route);
  assert.deepEqual(reimported.document.rawSamples, doc.rawSamples);
});

test("11. Red-team zigzag scribble on ඬ flags quality='poor' and never emits simultaneous multi-M paths", () => {
  const nda = sinhalaOf("ඬ");
  const zigzag = [
    [120, 180],
    [290, 120],
    [230, 240],
    [340, 210],
    [300, 290],
    [430, 270],
  ];
  const res = matchHandwritingToBase(
    nda.paths,
    makeRecording([zigzag]),
    nda.phaseEnds,
    nda.joinAfter,
  );
  assert.equal(res.route.quality, "poor", JSON.stringify(res.route));
  for (const d of res.paths) {
    assert.equal(
      (d.match(/\bM\b/g) ?? []).length,
      1,
      `no path may contain multiple M subpaths: ${d}`,
    );
  }

  // Meanwhile normal messy අ stays quality='good' and missing-stroke අ is 'partial'
  const a = sinhalaOf("අ");
  const messyA = a.paths.map((d) =>
    distort(samplePathPoints(d, 5), { dx: -40, dy: 20, sx: 0.78, sy: 0.85, wobble: 5 }),
  );
  const resMessyA = matchHandwritingToBase(
    a.paths,
    makeRecording(messyA),
    a.phaseEnds,
    a.joinAfter,
  );
  assert.equal(resMessyA.route.quality, "good");

  const partialA = matchHandwritingToBase(
    a.paths,
    makeRecording([samplePathPoints(a.paths[0], 5)]),
    a.phaseEnds,
    a.joinAfter,
  );
  assert.equal(partialA.route.quality, "partial");
});
