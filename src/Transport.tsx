import { Pause, Play, Repeat2, RotateCcw } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useMemo,
  useCallback,
  memo,
} from "react";
import { SpeedControl } from "./SpeedControl";
import { windowFor } from "./engine/motion";
import { Preview, Stage } from "./Stage";
import type { Letter } from "./data/sinhala";
import {
  playbackDuration,
  ranges,
  type Selection,
  type Style,
} from "./engine/selection";

type Props = {
  letter: Letter;
  style: Style;
  zoom: number;
  hidden: number[];
  next: (n: number) => void;
  update: (v: Partial<Style>) => void;
  reveal: () => void;
  selection: Selection;
  select: (part: Selection) => void;
};
const Steps = memo(function Steps({
  letter,
  selection,
  select,
  current,
  playAll,
}: Pick<Props, "letter" | "selection" | "select"> & {
  current: number;
  playAll: () => void;
}) {
  const phases = ranges(letter.phaseEnds);
  return (
    <div className="steps">
      <div className="frames" role="group" aria-label="단계별 재생">
        <button
          className="all-strokes"
          aria-label="전체 획 재생"
          title="전체 획 재생"
          aria-pressed={!selection}
          onClick={playAll}
        >
          <Preview letter={letter} selection={null} />
        </button>
        {phases.map((p, i) => (
          <button
            key={i}
            aria-label={i + 1 + "단계"}
            aria-pressed={
              selection?.stroke === p.stroke && selection.step === p.step
            }
            aria-current={i === current ? "step" : undefined}
            className={p.step === 1 && i > 0 ? "boundary" : ""}
            title={i + 1 + "단계 재생"}
            onClick={() => select({ ...p })}
          >
            <span>{i + 1}</span>
            <Preview letter={letter} selection={p} />
          </button>
        ))}
      </div>
    </div>
  );
});
export function Transport(props: Props) {
  const { letter, style: s, next, update, reveal, selection, select } = props;
  const ready = !!letter.paths.length;
  const [progress, seek] = useState(1);
  const [playing, play] = useState(false);
  const previous = useRef(selection);
  const position = useRef(1);
  const lengths = useMemo(
    () =>
      letter.paths.map((d) => {
        const path = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "path",
        );
        path.setAttribute("d", d);
        return path.getTotalLength();
      }),
    [letter],
  );
  const { start, end } = useMemo(
    () => windowFor(lengths, selection),
    [lengths, selection],
  );
  const phases = useMemo(
    () =>
      ranges(letter.phaseEnds).map((part) => ({
        ...part,
        ...windowFor(lengths, part),
      })),
    [lengths, letter],
  );
  const duration = playbackDuration(letter.paths.length, selection) / s.speed;
  const move = useCallback((value: number) => {
    position.current = value;
    seek(value);
  }, []);
  const go = useCallback(() => {
    move(start);
    reveal();
    play(true);
  }, [reveal, move, start]);
  const playAll = useCallback(
    () => (selection ? select(null) : go()),
    [selection, select, go],
  );
  const toggle = () => {
    if (!ready) return;
    if (playing) play(false);
    else if (progress >= end) go();
    else {
      reveal();
      play(true);
    }
  };
  // Reset before paint, including selections made from the inspector.
  useLayoutEffect(() => {
    if (previous.current !== selection) {
      previous.current = selection;
      go();
    }
  }, [selection, go]);
  const finished = progress >= end;
  useEffect(() => {
    if (!playing) return;
    if (finished && position.current >= end) {
      if (!s.loop) {
        play(false);
        return;
      }
      const timer = window.setTimeout(() => move(start), 700);
      return () => window.clearTimeout(timer);
    }
    let last = performance.now(),
      frame = 0;
    const tick = (now: number) => {
      const delta =
        (Math.max(0, now - last) * (end - start)) / (duration * 1000);
      last = now;
      const value = Math.min(end, position.current + delta);
      move(value);
      if (value < end) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, finished, duration, s.loop, selection, start, end, move]);
  function scrub(value: number) {
    play(false);
    reveal();
    if (selection && (value < start - 0.0001 || value > end + 0.0001)) {
      previous.current = null;
      select(null);
      move(value);
    } else move(Math.min(end, Math.max(start, value)));
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.repeat ||
        !(e.target instanceof HTMLElement) ||
        e.target.closest("input,[role=dialog],[role=switch]")
      )
        return;
      if (e.code === "Space" && e.target === document.body) {
        e.preventDefault();
        toggle();
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        next(e.key === "ArrowLeft" ? -1 : 1);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const current =
    progress >= end
      ? -1
      : phases.findIndex((p) => progress >= p.start && progress < p.end);
  return (
    <>
      <Stage {...props} progress={progress} lengths={lengths} />
      {!ready ? (
        <div className="preview-note">자형 미리보기</div>
      ) : (
        <div className="deck">
          <Steps
            letter={letter}
            selection={selection}
            select={select}
            current={current}
            playAll={playAll}
          />
          <div className="transport">
            <button
              className="play"
              aria-label={playing ? "일시정지" : "재생"}
              title="재생 / 일시정지"
              onClick={toggle}
            >
              {playing ? (
                <Pause fill="currentColor" />
              ) : (
                <Play fill="currentColor" />
              )}
            </button>
            <div className="timeline">
              <div className="rail" aria-hidden="true">
                {phases.map((p, i) => {
                  const inside = p.start >= start && p.end <= end;
                  return (
                    <span
                      key={i}
                      className={
                        "segment" +
                        (inside ? " inside" : "") +
                        (p.step === 1 ? " stroke-start" : "")
                      }
                      style={{
                        left: p.start * 100 + "%",
                        width: (p.end - p.start) * 100 + "%",
                      }}
                    >
                      <i
                        style={{
                          width:
                            Math.max(
                              0,
                              Math.min(
                                1,
                                (progress - p.start) / (p.end - p.start),
                              ),
                            ) *
                              100 +
                            "%",
                        }}
                      />
                    </span>
                  );
                })}
                <b style={{ left: progress * 100 + "%" }} />
              </div>
              <input
                type="range"
                aria-label="재생 위치"
                min={0}
                max={1}
                step=".0001"
                value={progress}
                onChange={(e) => scrub(+e.target.value)}
              />
            </div>
            <button
              className="icon restart"
              aria-label="문자 처음부터 재생"
              title="문자 처음부터 재생"
              onClick={playAll}
            >
              <RotateCcw />
            </button>
            <button
              className="icon"
              aria-label="선택 구간 반복"
              title="선택 구간 반복"
              aria-pressed={s.loop}
              onClick={() => update({ loop: !s.loop })}
            >
              <Repeat2 />
            </button>
            <SpeedControl
              value={s.speed}
              onChange={(speed) => update({ speed })}
            />
          </div>
        </div>
      )}
    </>
  );
}
