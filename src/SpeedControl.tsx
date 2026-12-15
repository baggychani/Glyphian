import { useEffect, useState } from "react";
import { speeds } from "./engine/selection";

const previewMs = 560;

// The long curve is shared across all three previews.
const sweep = "M3 17 C12 5 19 23 37 8";
const trails = [
  ["M10 16 C16 7 22 18 30 10"],
  ["M6 19 C14 9 21 22 34 11", "M9 11 Q13 7 20 9"],
  ["M3 21 C12 11 19 24 37 13", "M5 14 C12 6 20 17 34 7", "M8 7 Q13 4 21 6"],
];
function InkTrail({
  index,
  progress,
}: {
  index: number;
  progress: number | null;
}) {
  const lines = progress === null ? trails[index] : [sweep];
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 40 26"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
    >
      {lines.map((line, i) => (
        <path
          key={i}
          d={line}
          pathLength={1}
          strokeWidth={i === 0 ? 2.65 : 2.1}
          strokeDasharray={progress === null ? undefined : "1 1"}
          strokeDashoffset={progress === null ? undefined : 1 - progress}
        />
      ))}
    </svg>
  );
}

export function SpeedControl({
  value,
  onChange,
}: {
  value: number;
  onChange: (rate: number) => void;
}) {
  const [elapsed, setElapsed] = useState<number | null>(null);
  const previewing = elapsed !== null;
  const start = () => {
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      setElapsed((old) => old ?? 0);
  };
  useEffect(() => {
    if (!previewing) return;
    const startTime = performance.now();
    let frame: number;
    function tick(now: number) {
      const ms = Math.max(0, now - startTime);
      if (ms * speeds[0][0] >= previewMs) {
        setElapsed(null);
        return;
      }
      setElapsed(ms);
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [previewing]);
  return (
    <div
      className="pace"
      role="group"
      aria-label="재생 속도"
      onPointerEnter={(e) => {
        if (e.pointerType !== "touch") start();
      }}
      onPointerLeave={() => setElapsed(null)}
      onFocus={(e) => {
        if (
          e.target.matches(":focus-visible") &&
          !e.currentTarget.contains(e.relatedTarget)
        )
          start();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setElapsed(null);
      }}
    >
      {speeds.map(([rate, label], i) => (
        <button
          key={rate}
          aria-label={label}
          aria-pressed={value === rate}
          onClick={() => onChange(rate)}
        >
          <InkTrail
            index={i}
            progress={
              elapsed === null
                ? null
                : Math.min(1, (elapsed * rate) / previewMs)
            }
          />
        </button>
      ))}
    </div>
  );
}
