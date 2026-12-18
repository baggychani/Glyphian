import { useMemo, useState, useRef, useEffect, type PointerEvent } from "react";
import {
  Undo2,
  Redo2,
  Trash2,
  Eye,
  EyeOff,
  Play,
  Check,
  X,
} from "lucide-react";
import type { Letter, GlyphDocument } from "./engine/model";
import { inputPhases, asTake } from "./engine/document";
import { Demo } from "./Demo";
import { HoldDangerButton } from "./HoldDangerButton";
import type { Style } from "./engine/selection";
import { inkPath, type Point, type Recording, type Take } from "./engine/ink";

type Props = {
  letter: Letter;
  prepare: (t: Take) => GlyphDocument;
  style: Style;
  save: (take: Take) => Promise<void>;
  cancel: () => void;
};
export function WritingBoard({
  prepare,
  letter,
  style: s,
  save,
  cancel,
}: Props) {
  const [lines, setLines] = useState<Recording>([]);
  const [future, setFuture] = useState<Recording>([]);
  const [ghost, trace] = useState(true);

  const [previewing, setPreviewing] = useState(false);
  const [poorDoc, setPoorDoc] = useState<GlyphDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const [drawing, draw] = useState(false);
  const pen = useRef<{ id: number; points: Point[]; ctm: DOMMatrix | null } | null>(null);
  const live = useRef<SVGPathElement>(null);
  const origin = useRef(0);
  const paths = useMemo(() => lines.map((line) => inkPath(line)), [lines]);
  const make = () =>
    prepare({
      char: letter.char,
      id: crypto.randomUUID(),
      created: Date.now(),
      paths,
      ...inputPhases(letter, paths),
      samples: lines,
      guided: false,
      manual: true,
    });
  const preview = useMemo(
    () => (previewing && lines.length ? make() : null),
    [previewing, lines],
  );
  const undo = () => {
    if (!lines.length) return;
    setPoorDoc(null);
    setFuture([...future, lines.at(-1)!]);
    const next = lines.slice(0, -1);
    setLines(next);
    if (!next.length) setPreviewing(false);
  };
  const redo = () => {
    if (!future.length) return;
    setPoorDoc(null);
    setLines([...lines, future.at(-1)!]);
    setFuture(future.slice(0, -1));
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (busy || drawing) return;
      if (e.key === "Escape" && !lines.length) {
        cancel();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
      }
    };
    const warn = (e: BeforeUnloadEvent) => {
      if (lines.length) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("keydown", key);
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("beforeunload", warn);
    };
  });
  function append(e: PointerEvent<SVGSVGElement>, first = false) {
    const stroke = pen.current;
    if (!stroke || stroke.id !== e.pointerId) return;
    const matrix = stroke.ctm ?? e.currentTarget.getScreenCTM()?.inverse();
    if (!matrix) return;
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const event of events.length ? events : [e.nativeEvent]) {
      const { x, y } = new DOMPoint(
        event.clientX,
        event.clientY,
      ).matrixTransform(matrix);
      if (
        first &&
        !stroke.points.length &&
        (x < 0 || x > 500 || y < 0 || y > 400)
      )
        continue;
      const t = Math.max(
        stroke.points.at(-1)?.[2] ?? lines.at(-1)?.at(-1)?.[2] ?? 0,
        Math.round(event.timeStamp - origin.current),
      );
      const bounded = (n: number, max: number) =>
        Math.round(Math.max(0, Math.min(max, n)) * 100) / 100;
      stroke.points.push([bounded(x, 500), bounded(y, 400), t]);
    }
    if (stroke.points.length)
      live.current?.setAttribute("d", inkPath(stroke.points));
  }
  function start(e: PointerEvent<SVGSVGElement>) {
    if (busy || pen.current || e.button !== 0 || lines.length >= 128)
      return;
    if (!lines.length) origin.current = e.timeStamp;
    pen.current = {
      id: e.pointerId,
      points: [],
      ctm: e.currentTarget.getScreenCTM()?.inverse() ?? null,
    };
    append(e, true);
    if (!pen.current.points.length) {
      pen.current = null;
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    draw(true);
  }
  function finish(e: PointerEvent<SVGSVGElement>) {
    if (!pen.current || pen.current.id !== e.pointerId) return;
    if (e.type === "pointerup") {
      append(e);
      setPoorDoc(null);
      setLines([...lines, pen.current.points]);
      setFuture([]);
    }
    pen.current = null;
    live.current?.removeAttribute("d");
    draw(false);
  }
  async function persist(doc: GlyphDocument) {
    setBusy(true);
    try {
      await save(asTake(doc));
    } finally {
      setBusy(false);
    }
  }
  async function commit() {
    const doc = preview ?? make();
    if (doc.route?.quality === "poor" && !poorDoc) {
      setPoorDoc(doc);
      return;
    }
    setPoorDoc(null);
    await persist(doc);
  }
  return (
    <>
      <div className={"stage writing" + (s.dots ? " dots" : "")}>
        {preview ? (
          <Demo doc={preview} guides={s.guides} showPen={true} />
        ) : (
          <svg
            viewBox="-15 -34 530 468"
            aria-label="직접 필기"
            onPointerDown={start}
            onPointerMove={(e) => append(e)}
            onPointerUp={finish}
            onLostPointerCapture={finish}
            onPointerCancel={finish}
          >
            <rect
              x="0"
              y="0"
              width="500"
              height="400"
              rx="9"
              fill="none"
              stroke="#dadce7"
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
            />
            {s.guides &&
              [100, 150, 300].map((y) => (
                <line
                  key={y}
                  x1="0"
                  x2="500"
                  y1={y}
                  y2={y}
                  stroke="#d8daea"
                  strokeDasharray={y === 150 ? "4 5" : undefined}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            <g
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={s.weight}
            >
              {ghost &&
                (letter.staticPaths ?? letter.paths).map((d, i) => (
                  <path key={i} stroke="#e5e6ee" d={d} />
                ))}
              {paths.map((d, i) => (
                <path key={i} d={d} stroke={s.ink} />
              ))}
              <path stroke={s.ink} ref={live} />
            </g>
          </svg>
        )}
      </div>
      <div className="writing-foot">
        {lines.length >= 128 && (
          <div className="writing-notice" role="status">
            획은 최대 128개까지 저장할 수 있습니다.
          </div>
        )}
        {(poorDoc || preview?.route?.quality === "poor") && (
          <div className="match-warning" role="alert">
            <span>필기와 기본 자형의 대응이 불분명합니다.</span>
            <div className="match-warning-actions">
              <button
                type="button"
                onClick={() => {
                  setFuture([...future, ...lines.slice().reverse()]);
                  setLines([]);
                  setPoorDoc(null);
                  setPreviewing(false);
                }}
              >
                지우고 다시 쓰기
              </button>
              {poorDoc && (
                <button
                  type="button"
                  className="force-save"
                  disabled={busy}
                  onClick={() => persist(poorDoc)}
                >
                  그래도 저장
                </button>
              )}
              {poorDoc && (
                <button
                  type="button"
                  className="match-warning-close"
                  aria-label="경고 닫기"
                  onClick={() => setPoorDoc(null)}
                >
                  <X />
                </button>
              )}
            </div>
          </div>
        )}
        <fieldset className="write-actions" disabled={busy || drawing}>
          <HoldDangerButton
            className={lines.length ? "hold-pill" : "icon"}
            requireHold={lines.length > 0}
            title={lines.length ? "1.5초 눌러 저장하지 않고 나가기" : "나가기"}
            aria-label={lines.length ? "필기 나가기" : "필기 취소"}
            onConfirm={cancel}
          >
            <X />
            {lines.length > 0 && "나가기"}
          </HoldDangerButton>
          <i />
          <button
            className="icon"
            title="실행 취소"
            aria-label="실행 취소"
            disabled={!lines.length}
            onClick={undo}
          >
            <Undo2 />
          </button>
          <button
            className="icon"
            title="다시 실행"
            aria-label="다시 실행"
            disabled={!future.length}
            onClick={redo}
          >
            <Redo2 />
          </button>
          <HoldDangerButton
            className="hold-pill"
            title="1.5초 눌러 캔버스 비우기"
            aria-label="모두 지우기"
            disabled={!lines.length}
            onConfirm={() => {
              setPoorDoc(null);
              setFuture([...future, ...lines.slice().reverse()]);
              setLines([]);
              setPreviewing(false);
            }}
          >
            <Trash2 />
            지우기
          </HoldDangerButton>
          <i />
          <button
            className="icon"
            title="밑글자"
            aria-label="밑글자"
            aria-pressed={ghost}
            onClick={() => trace(!ghost)}
          >
            {ghost ? <Eye /> : <EyeOff />}
          </button>
          <button
            className="icon"
            title="재생 미리보기"
            disabled={!lines.length}
            aria-label="재생 미리보기"
            aria-pressed={previewing}
            onClick={() => setPreviewing(!previewing)}
          >
            <Play />
          </button>
          <button
            className="commit"
            aria-label="필기 저장"
            disabled={!lines.length}
            onClick={commit}
          >
            <Check />
            저장
          </button>
        </fieldset>
      </div>
    </>
  );
}
