import type { Letter, LetterVariant } from "../engine/model";

// Hangul Compatibility Jamo (U+3131–U+3163): 19 consonants + 21 vowels = 40 jamo.
// Stroke order follows Korean writing pedagogy with user-specified conventions:
// - ㅈ / ㅊ / ㅉ default to the 2/3/4-stroke handwritten form, with 3/4/6-stroke
//   print/gothic alternate SVGs selectable per letter.
// - ㅊ and ㅎ top stroke is horizontal; ㅌ draws ㄷ first then the middle bar.
const rows: [number, string, string, string][] = [
  [
    0,
    "기본 자음",
    "ㄱ ㄴ ㄷ ㄹ ㅁ ㅂ ㅅ ㅇ ㅈ ㅊ ㅋ ㅌ ㅍ ㅎ",
    "g n d r/l m b s ng j ch k t p h",
  ],
  [0, "쌍자음", "ㄲ ㄸ ㅃ ㅆ ㅉ", "kk tt pp ss jj"],
  [
    1,
    "기본 모음",
    "ㅏ ㅑ ㅓ ㅕ ㅗ ㅛ ㅜ ㅠ ㅡ ㅣ",
    "a ya eo yeo o yo u yu eu i",
  ],
  [
    1,
    "복합 모음",
    "ㅐ ㅒ ㅔ ㅖ ㅘ ㅙ ㅚ ㅝ ㅞ ㅟ ㅢ",
    "ae yae e ye wa wae oe wo we wi ui",
  ],
];

type VariantSpec = { id: string; label: string; file: string };

export const hangulVariantSpecs: Record<string, VariantSpec[]> = {
  ㅈ: [
    { id: "default", label: "기본 (2획)", file: "3148" },
    { id: "print", label: "인쇄 (3획)", file: "3148-print" },
  ],
  ㅊ: [
    { id: "default", label: "기본 (3획)", file: "314a" },
    { id: "print", label: "인쇄 (4획)", file: "314a-print" },
  ],
  ㅉ: [
    { id: "default", label: "기본 (4획)", file: "3149" },
    { id: "print", label: "인쇄 (6획)", file: "3149-print" },
  ],
};

export function extractSvgPaths(svg: string | undefined): string[] {
  if (!svg) return [];
  return Array.from(svg.matchAll(/\bd="([^"]+)"/g), (m) => m[1]);
}

export function charSvgId(char: string): string {
  return Array.from(char, (c) =>
    c.codePointAt(0)!.toString(16).padStart(4, "0"),
  ).join("-");
}

export const hangulCatalog = rows.flatMap(([group, family, chars, roman]) => {
  const names = roman.split(" ");
  return chars.split(" ").map((char, i) => ({
    char,
    name: names[i],
    group,
    family,
    code:
      "U+" + char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0"),
  }));
});

export function buildHangulLetters(
  svgByFile: Record<string, string>,
): Letter[] {
  const readPaths = (file: string) =>
    extractSvgPaths(svgByFile[`./hangul/${file}.svg`] ?? svgByFile[`${file}.svg`]);

  return hangulCatalog.map((entry) => {
    const baseFile = charSvgId(entry.char);
    const paths = readPaths(baseFile);
    const phaseEnds = paths.map(() => [1]);
    const specs = hangulVariantSpecs[entry.char];
    const variants: LetterVariant[] | undefined = specs?.map((spec) => {
      const vPaths = readPaths(spec.file);
      return {
        id: spec.id,
        label: spec.label,
        paths: vPaths,
        phaseEnds: vPaths.map(() => [1]),
        joinAfter: [],
      };
    });
    return {
      ...entry,
      paths,
      phaseEnds,
      joinAfter: [],
      variants,
      evidence: "authored",
      previewBox: "70 58 360 284",
    };
  });
}
