import test from "node:test";
import assert from "node:assert/strict";
import { inkPath, parseDraft } from "../src/engine/ink.ts";
import { recordingClock } from "../src/engine/motion.ts";
const samples = [
  [
    [10, 20, 0],
    [50, 40, 100],
    [80, 80, 400],
  ],
  [
    [110, 150, 700],
    [160, 240, 1100],
  ],
];
const draft = {
  format: "glyphian-draft-v1",
  script: "Sinhala",
  character: "ග",
  viewBox: [0, 0, 500, 400],
  samples,
  paths: samples.map((line) => inkPath(line)),
  phaseEnds: [[1], [1]],
};
test("handwritten JSON restores a separate copy and rejects invalid timing", () => {
  const text = JSON.stringify(draft);
  const copy = parseDraft(text, ["ග"]);
  assert.deepEqual(copy.samples, samples);
  assert.deepEqual(copy.paths, draft.paths);
  assert.notEqual(parseDraft(text, ["ග"]).id, copy.id);
  assert.throws(() => parseDraft(text.replace("700", "200"), ["ග"]));
  assert.throws(() => parseDraft(text.replace("M 10", "X 10"), ["ග"]));
});
test("handwriting preserves the pen lift and can replay a single stroke", () => {
  const whole = recordingClock(samples, [40, 60], 0, 1);
  assert.equal(whole.duration, 1100);
  assert.equal(whole.at(100), whole.at(whole.seek(whole.at(100))));
  assert.equal(whole.at(525), 0.4);
  assert.equal(whole.at(1100), 1);
  const second = recordingClock(samples, [40, 60], 1, 1);
  assert.equal(second.at(0), 0.4);
  assert.equal(second.duration, 400);
  assert.equal(second.at(400), 1);
});
