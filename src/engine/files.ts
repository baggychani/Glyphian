import type { Track, GlyphDocument } from "./model";
import { asTake } from "./document.ts";
import { parseDraft } from "./ink.ts";
const fail = (): never => {
  throw Error("Glyphian 파일 형식을 확인해 주세요.");
};
function checkTrack(t: Track) {
  if (
    t.editedTiming !== undefined &&
    (!Array.isArray(t.editedTiming) ||
      t.editedTiming.length !== t.paths.length ||
      t.editedTiming.some(
        (row) =>
          !Array.isArray(row) ||
          row.some(
            (p, i) =>
              !Number.isFinite(p.time) ||
              !Number.isFinite(p.distance) ||
              p.distance < 0 ||
              p.distance > 1 ||
              (i > 0 &&
                (p.time < row[i - 1].time || p.distance < row[i - 1].distance)),
          ),
      ))
  )
    fail();
  if (
    !Array.isArray(t.paths) ||
    !t.paths.length ||
    t.paths.length > 128 ||
    t.phaseEnds.length !== t.paths.length ||
    !Array.isArray(t.joinAfter) ||
    !Array.isArray(t.lifts) ||
    !Array.isArray(t.tempos)
  )
    fail();
  if (
    t.marks &&
    (!Array.isArray(t.marks) ||
      t.marks.some(
        (m) =>
          !Number.isInteger(m.stroke) ||
          !t.paths[m.stroke] ||
          !Number.isFinite(m.fraction) ||
          m.fraction <= 0 ||
          m.fraction >= 1,
      ))
  )
    fail();
  t.paths.forEach((d, i) => {
    const row = t.phaseEnds[i];
    if (
      typeof d !== "string" ||
      !/^M[0-9 .,-]+[LCQ]/.test(d) ||
      !/^[MLCQ0-9. ,\s-]+$/.test(d) ||
      !Array.isArray(row) ||
      row.at(-1) !== 1 ||
      row.some((u, k) => !Number.isFinite(u) || u <= (row[k - 1] ?? 0))
    )
      fail();
  });
  if (
    t.joinAfter.some(
      (i) => !Number.isInteger(i) || i < 0 || i >= t.paths.length - 1,
    ) ||
    t.lifts.some((ms) => ms != null && (!Number.isFinite(ms) || ms < 0)) ||
    t.tempos.some(
      (a) => !Number.isFinite(a.factor) || a.factor <= 0 || a.factor > 10,
    )
  )
    fail();
  if (
    t.samples &&
    ((!t.route && t.samples.length !== t.paths.length) ||
      !Array.isArray(t.samples) ||
      t.samples.some(
        (line) =>
          !Array.isArray(line) ||
          !line.length ||
          line.some(
            (p) =>
              !Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite),
          ),
      ))
  )
    fail();
  if (t.route) {
    if (
      !Array.isArray(t.route.strokes) ||
      !Number.isFinite(t.route.coverage) ||
      !Number.isFinite(t.route.confidence) ||
      !Array.isArray(t.route.missing)
    )
      fail();
    for (const st of t.route.strokes) {
      if (
        !Array.isArray(st.segments) ||
        !Number.isFinite(st.startTime) ||
        !Number.isFinite(st.endTime) ||
        st.segments.some(
          (r) =>
            !Number.isInteger(r.sourcePathId) ||
            r.sourcePathId < 0 ||
            !Number.isInteger(r.sourceSegmentId) ||
            r.sourceSegmentId < 0 ||
            !Number.isFinite(r.fromT) ||
            !Number.isFinite(r.toT) ||
            typeof r.reversed !== "boolean",
        )
      )
        fail();
      if (
        st.timing &&
        (!Array.isArray(st.timing) ||
          st.timing.some(
            (pt) => !Number.isFinite(pt.time) || !Number.isFinite(pt.distance),
          ))
      )
        fail();
    }
  }
}
export function loadFile(text: string, chars: string[]) {
  const d: GlyphDocument = JSON.parse(text);
  if (d.format !== "glyphian-v2") return parseDraft(text, chars);
  checkTrack(d);
  if (
    typeof d.unicode !== "string" ||
    typeof d.font.id !== "string" ||
    !Array.isArray(d.metrics.guides) ||
    !d.metrics.guides.every(Number.isFinite) ||
    !Array.isArray(d.lengths) ||
    typeof d.font.d !== "string" ||
    !Array.isArray(d.score.ticks) ||
    !Array.isArray(d.regions.runs) ||
    !Number.isFinite(d.style.speed) ||
    d.style.speed <= 0 ||
    !Number.isFinite(d.style.width) ||
    typeof d.style.ink !== "string" ||
    typeof d.verification !== "string" ||
    !d.system.columns.every((n) => Number.isInteger(n) && n > 0 && n <= 32)
  )
    fail();
  if (
    d.score.flights &&
    (!Array.isArray(d.score.flights) ||
      d.score.flights.some(
        (f) =>
          !Number.isFinite(f.start) ||
          !Number.isFinite(f.end) ||
          !Array.isArray(f.from) ||
          !Array.isArray(f.to) ||
          ![...f.from, ...f.to].every(Number.isFinite),
      ))
  )
    fail();
  if (
    typeof d.character !== "string" ||
    !d.character ||
    typeof d.romanization !== "string" ||
    typeof d.script !== "string" ||
    !d.script ||
    d.script !== d.system.id ||
    typeof d.system.label !== "string" ||
    typeof d.system.lang !== "string" ||
    !Array.isArray(d.system.tabs) ||
    !d.system.tabs.every((s) => typeof s === "string") ||
    !Array.isArray(d.system.columns) ||
    !d.system.tabs.length ||
    String(d.viewBox) !== "0,0,500,400" ||
    typeof d.font.name !== "string" ||
    !/^M[MLCQZ0-9. ,\s-]+$/.test(d.font.d) ||
    !Number.isFinite(d.font.weight) ||
    !Array.isArray(d.originalPaths) ||
    d.originalPaths.some((p) => typeof p !== "string") ||
    !d.fit ||
    !d.metrics ||
    d.lengths.length !== d.paths.length ||
    d.lengths.some((l) => !Number.isFinite(l) || l <= 0) ||
    d.regions.width !== 500 ||
    d.regions.height !== 400 ||
    (!d.regions.runs.length && d.style.mode !== "center") ||
    !/^#[0-9a-f]{6}$/i.test(d.style.ink) ||
    !(d.style.width >= 4 && d.style.width <= 36) ||
    !["font", "center"].includes(d.style.mode)
  )
    fail();
  let end = 0;
  for (const [a, n, v] of d.regions.runs) {
    if (
      ![a, n, v].every(Number.isInteger) ||
      a < end ||
      n <= 0 ||
      a + n > 200000 ||
      v < 65536 ||
      v >= (d.paths.length + 1) * 65536
    )
      fail();
    end = a + n;
  }
  let at = 0,
    ms = 0;
  for (const tick of d.score.ticks) {
    if (
      !Number.isFinite(tick.ms) ||
      !Number.isFinite(tick.at) ||
      tick.ms < ms ||
      tick.at < at
    )
      fail();
    at = tick.at;
    ms = tick.ms;
  }
  if (
    at !== 1 ||
    ms <= 0 ||
    d.score.ticks[0].at !== 0 ||
    !Array.isArray(d.score.landmarks)
  )
    fail();
  if (d.revision) {
    if (
      !Array.isArray(d.revision.history) ||
      !Number.isInteger(d.revision.cursor) ||
      !d.revision.history[d.revision.cursor] ||
      typeof d.revision.notes !== "string" ||
      typeof d.revision.source !== "string"
    )
      fail();
    for (const h of d.revision.history) {
      checkTrack(h.track);
      if (typeof h.name !== "string") fail();
    }
  }
  return asTake(d);
}
export function downloadSvg(doc: GlyphDocument, paths: string[]) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", doc.viewBox.join(" "));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", doc.style.ink);
  svg.setAttribute("stroke-width", String(doc.style.width));
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  const title = document.createElementNS(svg.namespaceURI, "title");
  title.textContent = doc.character;
  svg.append(title);
  for (const d of paths) {
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  const data = new XMLSerializer().serializeToString(svg);
  saveBlob(
    new Blob([data], { type: "image/svg+xml" }),
    "Glyphian-" + doc.unicode + ".svg",
  );
}
export async function download(doc: GlyphDocument, html: boolean) {
  const json = JSON.stringify(doc);
  let data = json;
  if (html) {
    const res = await fetch("/sdk/glyphian.iife.js");
    if (!res.ok) throw Error();
    const js = await res.text();
    if (!js.includes("StrokePlayer")) throw Error();
    data =
      '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Glyphian</title><style>body{display:grid;place-content:center;min-height:96vh}main{width:min(94vw,95vh,780px)}button{color:white;background:#5743cd;border:none;border-radius:22px;padding:12px 24px;margin:auto;cursor:pointer}</style><main></main><button>재생</button><script>' +
      js +
      '\nconst p=new Glyphian.StrokePlayer(document.querySelector("main"),' +
      json.replaceAll("<", "\\u003c") +
      ');const b=document.querySelector("button");b.onclick=()=>{if(p.playing)p.pause();else p.play();b.textContent=p.playing?"일시정지":"재생"};p.canvas.onended=()=>b.textContent="재생";p.canvas.addEventListener("ended",()=>b.textContent="재생");</script></html>';
  }
  saveBlob(
    new Blob([data], { type: html ? "text/html" : "application/json" }),
    "Glyphian-" + doc.unicode + (html ? ".html" : ".json"),
  );
}
function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
