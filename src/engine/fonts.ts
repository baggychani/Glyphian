import type { Font } from "fontkit";
let create: typeof import("fontkit").create;
import type { Outline } from "./model";
import sinhala from "@fontsource-variable/noto-sans-sinhala/files/noto-sans-sinhala-sinhala-wght-normal.woff2?url";
import roman from "../fonts/noto-roman.woff2?url";
import devanagari from "@fontsource-variable/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-wght-normal.woff2?url";
import hangul from "pretendard/dist/web/static/woff2-subset/Pretendard-Regular.subset.woff2?url";
export type Face = {
  id: string;
  name: string;
  family: string;
  min: number;
  max: number;
  font: Font;
};
export function face(bytes: Uint8Array, id: string): Face {
  const font = create(bytes);
  if (!("layout" in font)) throw Error("개별 글꼴 파일을 선택하세요.");
  const axis = font.variationAxes?.wght;
  const family = "Glyphian" + id.replace(/[^a-z0-9]/gi, "");
  const f = new FontFace(
    family,
    bytes.slice().buffer,
    axis ? { weight: axis.min + " " + axis.max } : {},
  );
  document.fonts.add(f);
  void f.load().catch(() => {});
  return {
    id,
    font,
    family,
    name: font.familyName || font.fullName || id,
    min: axis?.min ?? 400,
    max: axis?.max ?? 400,
  };
}
export async function fonts() {
  ({ create } = await import("fontkit"));
  return Promise.all(
    [
      ["noto-si", sinhala],
      ["noto-roman", roman],
      ["noto-deva", devanagari],
      ["pretendard-kr", hangul],
    ].map(async ([id, url]) =>
      face(new Uint8Array(await (await fetch(url)).arrayBuffer()), id),
    ),
  );
}
export function outline(
  face: Face,
  character: string,
  requested: number,
): Outline {
  const weight = Math.max(face.min, Math.min(requested, face.max));
  const font =
    face.min === face.max
      ? face.font
      : face.font.getVariation({ wght: weight });
  const run = font.layout(character);
  if (!run.glyphs.length || run.glyphs.some((g) => !g.id))
    throw Error("글꼴에 " + character + " 글자가 없습니다.");
  const { minX, minY, maxX, maxY } = run.bbox;
  const w = maxX - minX,
    h = maxY - minY;
  if (!(w > 0 && h > 0)) throw Error("빈 글리프입니다.");
  const scale = Math.min(
    438 / w,
    270 / h,
    Math.max(202 / h, Math.min(240 / h, 280 / w)),
  );
  const left = 250 - (w * scale) / 2,
    top = 200 - (h * scale) / 2;
  let x = 0,
    y = 0,
    d = "";
  const round = (v: number) => Math.round(v * 1000) / 1000;
  run.glyphs.forEach((glyph, i) => {
    const pos = run.positions[i];
    for (const c of glyph.path.commands) {
      const op = (
        {
          moveTo: "M",
          lineTo: "L",
          quadraticCurveTo: "Q",
          bezierCurveTo: "C",
          closePath: "Z",
        } as Record<string, string>
      )[c.command];
      if (!op) throw Error("지원하지 않는 글꼴 윤곽입니다.");
      d +=
        op +
        c.args
          .map((v: number, k: number) =>
            round(
              k % 2
                ? top + (maxY - v - y - pos.yOffset) * scale
                : left + (v + x + pos.xOffset - minX) * scale,
            ),
          )
          .join(" ");
    }
    x += pos.xAdvance;
    y += pos.yAdvance;
  });
  return {
    id: face.id,
    name: face.name,
    weight,
    version: font.version ?? "",
    glyphs: run.glyphs.map((g) => g.id),
    unitsPerEm: font.unitsPerEm,
    d,
    box: [left, top, w * scale, h * scale],
    baseline: top + maxY * scale,
  };
}
