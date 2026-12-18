import type { Letter, LetterVariant } from "./engine/model";
import { useMemo, useState, useEffect } from "react";
import { PictureInPicture2, X } from "lucide-react";
import { inkPath } from "./engine/ink";
import { jerk } from "./engine/score";
import { phase, windowFor } from "./engine/motion";
import type { Selection, Style } from "./engine/selection";

type Props = {
  letter: Letter;
  style: Style;
  zoom: number;
  hidden: number[];
  progress: number;
  lengths: number[];
  penMs?: number;
  selection: Selection;
  variants?: LetterVariant[];
  variantId?: string;
  onVariant?: (id: string) => void;
};
function piece(path: string, from: number, to: number, stroke: string) {
  if (to <= from) return null;
  if (from === 0 && to >= 1 - 1e-9) return <path d={path} stroke={stroke} />;
  return (
    <path
      d={path}
      stroke={stroke}
      pathLength={1}
      strokeDasharray={`${to - from} 2`}
      strokeDashoffset={-from}
    />
  );
}
export function Preview({
  letter,
  selection,
}: {
  letter: Letter;
  selection: Selection;
}) {
  return (
    <svg
      className="sample"
      viewBox={letter.previewBox}
      aria-hidden="true"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="21"
    >
      {letter.paths.map((d, i) => (
        <path key={i} d={d} stroke={selection ? "#d6d8e1" : "currentColor"} />
      ))}
      {selection &&
        letter.paths.map((path, i) => {
          const last = selection.lastStroke ?? selection.stroke;
          if (i < selection.stroke || i > last) return null;
          return (
            <g key={i}>
              {piece(
                path,
                i === selection.stroke ? selection.from : 0,
                i === last ? selection.to : 1,
                "currentColor",
              )}
            </g>
          );
        })}
    </svg>
  );
}
export function Stage({
  letter,
  style: s,
  zoom,
  hidden,
  progress,
  lengths,
  penMs,
  selection,
  variants,
  variantId,
  onVariant,
}: Props) {
  const { start, end } = windowFor(lengths, selection);
  const geometry = useMemo(
    () =>
      letter.paths.map((d) => {
        const p = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "path",
        );
        p.setAttribute("d", d);
        return p;
      }),
    [letter],
  );
  const flight =
    penMs === undefined
      ? undefined
      : letter.doc?.score.flights?.find(
          (f) => penMs >= f.start && penMs < f.end,
        );
  function pen() {
    if (penMs === undefined || progress >= end) return null;
    let x, y;
    if (flight) {
      const u = (penMs - flight.start) / (flight.end - flight.start),
        f = jerk(u);
      x = flight.from[0] + f * (flight.to[0] - flight.from[0]);
      y =
        flight.from[1] +
        f * (flight.to[1] - flight.from[1]) -
        14 * Math.sin(u * Math.PI);
    } else {
      const i = geometry.findIndex((_, j) => phase(progress, j, lengths) < 1);
      if (i < 0 || hidden.includes(i)) return null;
      const p = geometry[i];
      ({ x, y } = p.getPointAtLength(
        phase(progress, i, lengths) * p.getTotalLength(),
      ));
    }
    return (
      <circle
        cx={x}
        cy={y}
        r={flight ? 4 : 5}
        fill={flight ? "#998dde" : "#6952eb"}
        stroke="white"
        strokeWidth={1.7}
      />
    );
  }
  const rawSamples = letter.doc?.rawSamples;
  const hasRaw = !!(rawSamples && rawSamples.length);
  const [pipOpen, setPipOpen] = useState(false);
  useEffect(() => {
    if (!hasRaw) setPipOpen(false);
  }, [hasRaw, letter.char]);
  const rawPaths = useMemo(
    () => (rawSamples ? rawSamples.map((line) => inkPath(line)) : []),
    [rawSamples],
  );
  const rawSync = useMemo(() => {
    if (!rawPaths.length) return [];
    const routeStrokes = letter.doc?.route?.strokes;
    return rawPaths.map((d, rawIdx) => {
      if (routeStrokes?.length) {
        const indices: number[] = [];
        routeStrokes.forEach((st, mi) => {
          if (st.rawStrokeIndex === rawIdx && !st.autoCompleted)
            indices.push(mi);
        });
        return { d, indices };
      }
      return { d, indices: rawIdx < lengths.length ? [rawIdx] : [] };
    });
  }, [rawPaths, letter.doc?.route, lengths.length]);
  const rawPhase = (indices: number[], at: number) => {
    if (!indices.length) return 0;
    let total = 0,
      done = 0;
    for (const idx of indices) {
      const len = lengths[idx] ?? 0;
      total += len;
      done += len * phase(at, idx, lengths);
    }
    return total > 0 ? done / total : 0;
  };
  return (
    <div className={"stage " + (s.dots ? "dots" : "")}>
      <svg
        viewBox="-15 -34 530 468"
        role="img"
        aria-label={letter.char + " 필기 캔버스"}
      >
        <g
          transform={`translate(250 200) scale(${zoom / 100}) translate(-250 -200)`}
        >
          {s.guides &&
            [0, 100, 150, 300, 400].map((y) => (
              <line
                key={y}
                x1="-16"
                x2="516"
                y1={y}
                y2={y}
                stroke={y === 100 || y === 300 ? "#c4c6d9" : "#e2e3ed"}
                strokeDasharray={y === 150 ? "4 5" : undefined}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          <g
            fill="none"
            strokeWidth={s.weight}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {!letter.paths.length &&
              letter.staticPaths?.map((d, i) => (
                <path key={i} d={d} stroke={s.ink} />
              ))}
            {s.ghost &&
              letter.paths.map((d, i) =>
                hidden.includes(i) ? null : (
                  <path key={"g" + i} d={d} stroke="#e6e7ee" />
                ),
              )}
            {letter.paths.map((d, i) => {
              if (hidden.includes(i)) return null;
              const from = phase(start, i, lengths);
              return <g key={"b" + i}>{piece(d, 0, from, "#a5a6b7")}</g>;
            })}
            {letter.paths.map((d, i) => {
              if (hidden.includes(i)) return null;
              const from = phase(start, i, lengths),
                to = phase(Math.min(end, progress), i, lengths);
              return <g key={"k" + i}>{piece(d, from, to, s.ink)}</g>;
            })}
          </g>
          {pen()}
        </g>
      </svg>
      {variants && variants.length > 1 && onVariant && (
        <div className="variant-switch" role="group" aria-label="자형 타입">
          {variants.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={v.id === variantId}
              onClick={() => onVariant(v.id)}
            >
              {v.label}
            </button>
          ))}
        </div>
      )}
      {hasRaw &&
        (pipOpen ? (
          <div className="raw-pip" role="region" aria-label="내 필기 원본">
            <button
              className="pip-close"
              aria-label="내 필기 원본 닫기"
              title="닫기"
              onClick={() => setPipOpen(false)}
            >
              <X />
            </button>
            <svg
              viewBox="0 0 500 400"
              aria-hidden="true"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={Math.max(10, Math.round(s.weight * 0.78))}
            >
              {rawSync.map(({ d }, i) => (
                <path key={"rg" + i} d={d} stroke="#e6e7ee" />
              ))}
              {rawSync.map(({ d, indices }, i) => {
                const from = rawPhase(indices, start);
                return <g key={"rb" + i}>{piece(d, 0, from, "#a5a6b7")}</g>;
              })}
              {rawSync.map(({ d, indices }, i) => {
                const from = rawPhase(indices, start);
                const to = rawPhase(indices, Math.min(end, progress));
                return <g key={"rk" + i}>{piece(d, from, to, s.ink)}</g>;
              })}
            </svg>
          </div>
        ) : (
          <button
            className="pip-trigger"
            aria-label="내 필기 원본 보기"
            title="내 필기 원본 보기"
            aria-expanded={false}
            onClick={() => setPipOpen(true)}
          >
            <PictureInPicture2 />
          </button>
        ))}
    </div>
  );
}
