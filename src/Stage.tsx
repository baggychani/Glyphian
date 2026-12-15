import type { Letter } from "./data/sinhala";
import { phase } from "./engine/motion";
import type { Selection, Style } from "./engine/selection";

type Props = {
  letter: Letter;
  style: Style;
  zoom: number;
  hidden: number[];
  progress: number;
  lengths: number[];
  selection: Selection;
};
function piece(path: string, from: number, to: number, stroke: string) {
  if (to <= from) return null;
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
      viewBox={letter.group === 0 ? "53 64 394 302" : "80 66 346 268"}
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
        piece(
          letter.paths[selection.stroke],
          selection.from,
          selection.to,
          "currentColor",
        )}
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
  selection,
}: Props) {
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
          {!letter.paths.length && (
            <text
              lang="si"
              x="250"
              y="252"
              textAnchor="middle"
              fill={s.ink}
              fontSize={letter.char === "ඐ" ? 155 : 190}
            >
              {letter.char}
            </text>
          )}
          <g
            fill="none"
            strokeWidth={s.weight}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <g>
              {letter.paths.map((d, i) => (
                <path
                  key={d}
                  d={d}
                  stroke={s.ghost && !hidden.includes(i) ? "#e6e7ee" : "none"}
                />
              ))}
            </g>
            {letter.paths.map((d, i) => {
              if (!lengths[i] || hidden.includes(i)) return null;
              if (!selection)
                return (
                  <g key={i}>
                    {piece(
                      d,
                      0,
                      i === 0
                        ? Math.max(0.00001, phase(progress, i, lengths))
                        : phase(progress, i, lengths),
                      s.ink,
                    )}
                  </g>
                );
              const { stroke, from, to } = selection;
              if (i < stroke) return <path key={i} d={d} stroke="#a5a6b7" />;
              if (i > stroke) return null;
              return (
                <g key={i}>
                  {piece(d, 0, from, "#a5a6b7")}
                  {piece(
                    d,
                    from,
                    Math.min(
                      to,
                      Math.max(from + 0.00001, phase(progress, i, lengths)),
                    ),
                    s.ink,
                  )}
                </g>
              );
            })}
          </g>
        </g>
      </svg>
    </div>
  );
}
