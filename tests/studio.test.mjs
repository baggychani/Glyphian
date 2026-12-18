import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ordered, letters, searchLetters, first } from "../src/data/sinhala.ts";
import { buildHangulLetters } from "../src/data/hangul.ts";
import { parseSvgPath } from "../src/engine/bezier.ts";
import { phase, adjacent, windowFor } from "../src/engine/motion.ts";
import {
  defaults,
  ranges,
  teachingSteps,
  restoreSpeed,
  speeds,
  wholeStroke,
} from "../src/engine/selection.ts";
test("standalone Sinhala inventory and search", () => {
  assert.equal(letters.filter((l) => l.group === 0).length, 18);
  assert.equal(letters.filter((l) => l.group === 1).length, 41);
  assert.equal(new Set(letters.map((l) => l.code)).size, 59);
  assert.ok(letters.every((l) => l.name && l.family));
  assert.equal(ordered.length, 59);
  assert.deepEqual(new Set(ordered), new Set(letters));
  assert.deepEqual(searchLetters("0d9c"), [first]);
  assert.equal(searchLetters("ඥ")[0].evidence, "shape-only");
  assert.equal(letters.filter((l) => l.paths.length).length, 59);
  assert.equal(letters.filter((l) => l.fsiPage).length, 32);
  assert.equal(letters.find((l) => l.char === "ෆ").name, "fa");
});
test("stroke intervals are continuous, ordered and clamped", () => {
  const lengths = [20, 80];
  assert.equal(phase(0.2, 0, lengths), 1);
  assert.equal(phase(0.2, 1, lengths), 0);
  for (let i = 0; i < 2; i++) {
    let last = 0;
    for (let j = 0; j <= 100; j++) {
      const n = phase(j / 100, i, lengths);
      assert.ok(n >= last && n <= 1);
      last = n;
    }
    assert.equal(last, 1);
  }
});
test("adjacent wraps the current list", () => {
  assert.equal(adjacent(0, -1, 8), 7);
  assert.equal(adjacent(7, 1, 8), 0);
});
test("every playable stroke is covered exactly once by its steps", () => {
  for (const letter of letters) {
    assert.equal(letter.paths.length, letter.phaseEnds.length, letter.char);
    const parts = ranges(letter.phaseEnds);
    letter.paths.forEach((_, i) => {
      const steps = parts.filter((p) => p.stroke === i);
      const whole = wholeStroke(i);
      let end = whole.from;
      for (const [index, part] of steps.entries()) {
        assert.equal(part.step, index + 1);
        assert.equal(part.from, end);
        assert.ok(part.to > part.from);
        end = part.to;
      }
      assert.equal(end, whole.to);
    });
  }
});
test("only the three supported speeds persist, with the middle as default", () => {
  const rates = speeds.map(([value]) => value);
  assert.deepEqual(rates, [0.35, 0.65, 1]);
  assert.equal(defaults.speed, rates[1]);
  for (const v of rates) assert.equal(restoreSpeed(v), v);
  for (const v of [
    undefined,
    null,
    NaN,
    -1,
    0,
    0.25,
    0.5,
    0.75,
    1.5,
    2,
    3,
    "1",
  ])
    assert.equal(restoreSpeed(v), defaults.speed);
});
test("every step starts and ends on the same full-letter clock", () => {
  for (const letter of letters.filter((l) => l.paths.length)) {
    const lengths = letter.paths.map((_, i) => 17 + i * 73);
    const full = windowFor(lengths, null);
    let cursor = full.start;
    const steps = teachingSteps(letter.phaseEnds, letter.joinAfter);
    assert.ok(steps.length >= 2 && steps.length <= 4, letter.char);
    for (const p of steps) {
      const { start, end } = windowFor(lengths, p);
      assert.equal(start, cursor);
      assert.ok(end > start);
      assert.ok(Math.abs(phase(start, p.stroke, lengths) - p.from) < 1e-8);
      assert.ok(
        Math.abs(phase(end, p.lastStroke ?? p.stroke, lengths) - p.to) < 1e-8,
      );
      cursor = end;
    }
    assert.equal(cursor, full.end);
  }
});
test("first eight vowels have motion, a source and a complete sequence", () => {
  const vowels = ordered.slice(0, 8);
  assert.equal(vowels.map((l) => l.char).join(""), "අආඇඈඉඊඋඌ");
  for (const letter of vowels) {
    assert.ok(letter.fsiPage);
    assert.ok(
      letter.paths.length > 0 && letter.paths.every((d) => d.startsWith("M ")),
    );
    assert.ok(teachingSteps(letter.phaseEnds, letter.joinAfter).length >= 2);
  }
});
test("Hangul 40 jamo and ㅈ·ㅊ·ㅉ variants have valid SVG stroke order and steps", () => {
  const dir = path.resolve("src/data/hangul");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".svg"));
  assert.equal(files.length, 43);
  const svgMap = Object.fromEntries(
    files.map((f) => [`./hangul/${f}`, fs.readFileSync(path.join(dir, f), "utf8")]),
  );
  const hangul = buildHangulLetters(svgMap);
  assert.equal(hangul.length, 40);
  assert.equal(hangul.filter((l) => l.group === 0).length, 19);
  assert.equal(hangul.filter((l) => l.group === 1).length, 21);
  assert.equal(new Set(hangul.map((l) => l.code)).size, 40);

  for (const l of hangul) {
    assert.ok(l.paths.length > 0, l.char);
    const sets = l.variants ?? [
      { id: "default", label: "기본", paths: l.paths, phaseEnds: l.phaseEnds, joinAfter: l.joinAfter },
    ];
    for (const v of sets) {
      assert.equal(v.paths.length, v.phaseEnds.length, `${l.char}:${v.id}`);
      const lengths = v.paths.map((d, i) => {
        const segs = parseSvgPath(d, i);
        const len = segs.reduce((s, p) => s + p.length, 0);
        assert.ok(len > 10, `${l.char}:${v.id} stroke ${i}`);
        return len;
      });
      const steps = teachingSteps(v.phaseEnds, v.joinAfter);
      assert.equal(steps.length, v.paths.length, `${l.char}:${v.id}`);
      let cursor = 0;
      for (const st of steps) {
        const { start, end } = windowFor(lengths, st);
        assert.equal(start, cursor);
        assert.ok(end > start);
        cursor = end;
      }
      assert.equal(cursor, 1);
    }
  }

  // Variant stroke counts: ㅈ(2/3), ㅊ(3/4), ㅉ(4/6)
  const byChar = Object.fromEntries(hangul.map((l) => [l.char, l]));
  assert.deepEqual(
    byChar["ㅈ"].variants?.map((v) => v.paths.length),
    [2, 3],
  );
  assert.deepEqual(
    byChar["ㅊ"].variants?.map((v) => v.paths.length),
    [3, 4],
  );
  assert.deepEqual(
    byChar["ㅉ"].variants?.map((v) => v.paths.length),
    [4, 6],
  );
  // ㅊ and ㅎ top stroke is horizontal; ㅌ finishes with middle horizontal
  for (const ch of ["ㅊ", "ㅎ"]) {
    const seg = parseSvgPath(byChar[ch].paths[0], 0)[0];
    assert.equal(seg.p[0][1], seg.p.at(-1)[1], `${ch} top tick should be horizontal`);
    assert.ok(seg.p.at(-1)[0] > seg.p[0][0], `${ch} top tick should go left-to-right`);
  }
  const tMid = parseSvgPath(byChar["ㅌ"].paths[2], 2)[0];
  assert.equal(tMid.p[0][1], 200);
  assert.equal(tMid.p.at(-1)[1], 200);
});
