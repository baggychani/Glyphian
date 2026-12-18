import { devanagari } from "./devanagari";
import { buildHangulLetters, charSvgId, extractSvgPaths } from "./hangul";
import { ordered, first } from "./sinhala";
import type { Script, Letter, GlyphDocument } from "../engine/model";
import { face, fonts, type Face, outline } from "../engine/fonts";
export function generic(char: string, group = 0): Letter {
  return {
    char,
    name: "",
    code: [...char]
      .map(
        (c) =>
          "U+" + c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0"),
      )
      .join(" "),
    group,
    family: String(group),
    paths: [],
    phaseEnds: [],
    joinAfter: [],
    evidence: "auto",
    previewBox: "0 0 500 400",
  };
}
const drawings = import.meta.glob<string>("./devanagari/*.svg", {
  eager: true,
  query: "?raw",
  import: "default",
});
const hangulDrawings = import.meta.glob<string>("./hangul/*.svg", {
  eager: true,
  query: "?raw",
  import: "default",
});
function staticPaths(char: string) {
  return extractSvgPaths(drawings[`./devanagari/${charSvgId(char)}.svg`]);
}
const builtins: Script[] = [
  {
    id: "Sinhala",
    label: "싱할라 문자",
    lang: "si",
    fontId: "noto-si",
    tabs: ["모음", "자음"],
    columns: [4, 6],
    first: first.char,
    letters: ordered.map((l) => ({ ...l, wide: "ඐඎ".includes(l.char) })),
  },
  {
    id: "Devanagari",
    label: "데바나가리 문자",
    lang: "hi",
    fontId: "noto-deva",
    tabs: ["모음", "자음"],
    columns: [4, 5],
    first: "अ",
    letters: devanagari.map((l) => ({
      ...generic(l.char),
      ...l,
      evidence: "catalog",
      staticPaths: staticPaths(l.char),
    })),
  },
  {
    id: "Hangul",
    label: "한글",
    lang: "ko",
    fontId: "pretendard-kr",
    tabs: ["자음", "모음"],
    columns: [5, 5],
    first: "ㄱ",
    letters: buildHangulLetters(hangulDrawings),
  },
];
export const primary = builtins[0];
type Asset = {
  id: string;
  script?: Script;
  bytes?: Uint8Array;
  doc?: GlyphDocument;
};
async function assets(asset?: Asset) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("glyphian-assets", 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore("assets", { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise<Asset[]>((resolve, reject) => {
      const t = db.transaction("assets", asset ? "readwrite" : "readonly");
      const store = t.objectStore("assets");
      if (asset) store.put(asset);
      const q = store.getAll();
      t.oncomplete = () => resolve(q.result);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}
export function addPack(scripts: Script[], doc: GlyphDocument) {
  const old = scripts.find((s) => s.id === doc.script);
  if (old?.letters.some((l) => l.char === doc.character)) return scripts;
  const l = { ...generic(doc.character), name: doc.romanization, doc };
  const pack = old
    ? { ...old, letters: [...old.letters, l] }
    : { ...doc.system, first: l.char, letters: [l] };
  return [...scripts.filter((s) => s.id !== pack.id), pack];
}
export const savePack = (doc: GlyphDocument) =>
  assets({ id: "doc:" + doc.script + ":" + doc.character, doc });
export async function setup() {
  const faces = await fonts();
  let scripts = builtins;
  const saved = await assets().catch(() => []);
  for (const a of saved)
    if (a.bytes)
      try {
        faces.push(face(a.bytes, a.id));
        if (a.script) scripts = [...scripts, a.script];
      } catch {
        console.warn("글꼴을 읽을 수 없습니다.");
      }
  for (const a of saved)
    if (a.doc && a.doc.script !== "Latin") scripts = addPack(scripts, a.doc);
  return { faces, scripts };
}
export async function register(
  file: File | undefined,
  label: string,
  lang: string,
  chars: string,
  current: string,
  existing: Face,
) {
  const id = crypto.randomUUID(),
    bytes = file ? new Uint8Array(await file.arrayBuffer()) : undefined;
  const f = bytes ? face(bytes, id) : existing;
  let script: Script | undefined;
  if (label) {
    const group = Array.from(
      new Intl.Segmenter(lang || "und", { granularity: "grapheme" }).segment(
        chars.trim(),
      ),
      (p) => p.segment,
    ).filter((c) => c.trim());
    const letters = [...new Set(group)].map((c) => generic(c));
    if (!letters.length) throw Error("문자를 입력하세요.");
    for (const l of letters) outline(f, l.char, 460);
    script = {
      id,
      label,
      lang: lang || "und",
      fontId: f.id,
      tabs: ["문자"],
      columns: [5],
      letters,
      first: letters[0].char,
    };
  } else outline(f, current, 460);
  await assets({ id, bytes, script });
  return { f, script };
}
