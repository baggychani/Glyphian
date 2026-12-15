import { useState, useMemo, useEffect, useRef } from "react";
import {
  Undo2,
  Redo2,
  History,
  Layers,
  Columns2,
  ArrowLeft,
  ArrowRight,
  ArrowLeftRight,
  Scissors,
  Combine,
  Trash2,
  Plus,
  MoveHorizontal,
  Play,
  Pause,
  X,
  Check,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import type {
  Frame,
  GlyphDocument,
  Track,
  StyleSpec,
  XY,
  Revision,
} from "./engine/model";
import { parseSvgPath, reverseSeg, serializeSegments } from "./engine/bezier";
import { curve, pathSamples } from "./engine/shape";
import { trackFrom, rebuild } from "./engine/document";
import { Demo, Comparison } from "./Demo";
import { HoldDangerButton } from "./HoldDangerButton";

const liftPresets: { label: string; ms: number | undefined }[] = [
  { label: "자동", ms: undefined },
  { label: "빠르게", ms: 100 },
  { label: "보통", ms: 220 },
  { label: "여유", ms: 420 },
];

function reverseExactPath(d: string): string {
  const segs = parseSvgPath(d);
  if (!segs.length) return d;
  return serializeSegments(segs.reverse().map(reverseSeg));
}

export function Editor({
  doc,
  lang,
  style,
  save,
  cancel,
}: {
  doc: GlyphDocument;
  lang: string;
  style: StyleSpec;
  save: (doc: GlyphDocument) => Promise<boolean>;
  cancel: () => void;
}) {
  const old = doc.revision;
  const [history, push] = useState<Frame[]>(
    old?.history ?? [{ name: "초기 상태", track: trackFrom(doc) }],
  );
  const [cursor, seek] = useState(old?.cursor ?? 0);
  const [s, choose] = useState(0);
  const [u, point] = useState(0.5);
  const [compare, setCompare] = useState(false);
  const [preview, play] = useState(false);
  const [raw, overlay] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [busy, lock] = useState(false);
  const historyRef = useRef<HTMLDivElement>(null);

  const t = history[cursor].track;
  const line = t.paths[s];
  const last = s === t.paths.length - 1;
  const multiSubpath = (line.match(/\bM\b/g)?.length ?? 0) > 1;
  const row = t.phaseEnds[s];
  const boundaries = row.slice(0, -1);
  const [drag, setDrag] = useState<XY[] | null>(null);
  const handle = useRef(-1);

  const nodes = useMemo(() => pathSamples(line, 17, 60), [line]);
  const pts = drag ?? nodes;
  const path = useMemo(() => pathSamples(line, 2), [line]);
  const at = (f: number) => path[Math.round(f * (path.length - 1))] ?? path[0];

  const nearest = boundaries.reduce(
    (i, f, j) =>
      Math.abs(f - u) < Math.abs((boundaries[i] ?? 10) - u) ? j : i,
    -1,
  );
  const selected =
    nearest >= 0 && Math.abs(boundaries[nearest] - u) < 0.012 ? nearest : -1;
  const k = row.findIndex((f) => f > u);
  const from = row[k - 1] ?? 0;
  const to = row[k] ?? 1;
  const tempo =
    t.tempos
      .slice()
      .reverse()
      .find((a) => a.stroke === s && a.from <= u && u < a.to)?.factor ?? 1;
  const strokeMarks = useMemo(
    () =>
      (t.marks ?? [])
        .filter((a) => a.stroke === s)
        .sort((a, b) => a.fraction - b.fraction),
    [t.marks, s],
  );
  const dirty = cursor !== (old?.cursor ?? 0);

  function jump(i: number, index = s) {
    seek(i);
    choose(Math.min(index, history[i].track.paths.length - 1));
    play(false);
    setDrag(null);
    setHistoryOpen(false);
  }

  function apply(name: string, patch: Partial<Track>, index = s) {
    const next = { ...t, ...patch };
    push([...history.slice(0, cursor + 1), { name, track: next }]);
    seek(cursor + 1);
    choose(index);
    play(false);
    setDrag(null);
  }

  useEffect(() => {
    if (!historyOpen) return;
    const outside = (e: Event) => {
      if (!historyRef.current?.contains(e.target as Node))
        setHistoryOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setHistoryOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", esc);
    };
  }, [historyOpen]);

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      if (e.key === "Escape" && !historyOpen && !dirty) {
        e.preventDefault();
        cancel();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey && cursor < history.length - 1) jump(cursor + 1);
        else if (!e.shiftKey && cursor) jump(cursor - 1);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const saved = useMemo(() => {
    const revision: Revision = {
      history,
      cursor,
      verified: old?.verified ?? false,
      source: old?.source ?? "",
      notes: old?.notes ?? "",
      date: new Date().toISOString(),
    };
    return () => ({
      ...rebuild(doc, t, revision),
      style,
      version: "edited",
      verification: old?.verified
        ? "user-verified"
        : t.automatic
          ? "inferred-order"
          : "draft",
      provenance: {
        parent: doc.provenance,
        verification: doc.verification,
        version: doc.version,
        revisionDate: old?.date,
      },
    });
  }, [history, cursor, t, doc, style, old]);

  const demo = useMemo(() => (preview ? saved() : null), [saved, preview]);

  function changePhase(list: number[], label = "단계 조정") {
    apply(label, {
      phaseEnds: t.phaseEnds.map((r, i) =>
        i === s ? [...list.sort((a, b) => a - b), 1] : r,
      ),
    });
  }

  function route(name: string, d: string, reverse = false) {
    apply(name, {
      manual: true,
      paths: t.paths.map((v, i) => (i === s ? d : v)),
      phaseEnds: t.phaseEnds.map((r, i) =>
        i === s && reverse ? [...boundaries.map((v) => 1 - v).reverse(), 1] : r,
      ),
      ...(reverse
        ? {
            recorded: false,
            samples: undefined,
            marks: t.marks?.map((a) =>
              a.stroke === s ? { ...a, fraction: 1 - a.fraction } : a,
            ),
            tempos: t.tempos.map((a) =>
              a.stroke === s ? { ...a, from: 1 - a.to, to: 1 - a.from } : a,
            ),
          }
        : {}),
    });
  }

  function restructure(op: "split" | "merge" | "delete" | "left" | "right") {
    const list = t.paths.map((d, i) => ({
      d,
      row: t.phaseEnds[i],
      i,
      rs: t.route?.strokes[i],
    }));
    let index = s;
    if (op === "split") {
      const p = Math.max(
          1,
          Math.min(path.length - 2, Math.round((path.length - 1) * u)),
        ),
        f = p / (path.length - 1);
      if (!p || p === path.length - 1) return;
      list.splice(
        s,
        1,
        {
          d: curve(path.slice(0, p + 1)),
          row: [
            ...boundaries.filter((v) => v < f - 0.005).map((v) => v / f),
            1,
          ],
          i: -1,
          rs: undefined,
        },
        {
          d: curve(path.slice(p)),
          row: [
            ...boundaries
              .filter((v) => v > f + 0.005)
              .map((v) => (v - f) / (1 - f)),
            1,
          ],
          i: -1,
          rs: undefined,
        },
      );
    } else if (op === "merge") {
      const b = pathSamples(t.paths[s + 1], 2);
      const ratio = (path.length - 1) / (path.length + b.length - 2);
      list.splice(s, 2, {
        d: curve([...path, ...b]),
        row: [
          ...row.map((v) => ratio * v),
          ...t.phaseEnds[s + 1].map((v) =>
            v === 1 ? 1 : ratio + (1 - ratio) * v,
          ),
        ],
        i: -1,
        rs: undefined,
      });
    } else if (op === "delete") {
      list.splice(s, 1);
      index = Math.min(index, list.length - 1);
    } else {
      index = s + (op === "left" ? -1 : 1);
      [list[s], list[index]] = [list[index], list[s]];
    }
    const joins: number[] = [];
    list.forEach((a, j) => {
      if (t.joinAfter.includes(a.i) && list[j + 1]?.i === a.i + 1)
        joins.push(j);
    });
    const keepRoute =
      (op === "left" || op === "right" || op === "delete") &&
      !!t.route &&
      list.every((v) => !!v.rs);
    apply(
      {
        split: "획 분리",
        merge: "획 합치기",
        delete: "획 삭제",
        left: "순서 변경",
        right: "순서 변경",
      }[op],
      {
        paths: list.map((v) => v.d),
        phaseEnds: list.map((v) => v.row),
        joinAfter: joins,
        manual: true,
        recorded: keepRoute ? t.recorded : false,
        samples: keepRoute ? t.samples : undefined,
        route: keepRoute
          ? { ...t.route!, strokes: list.map((v) => v.rs!) }
          : undefined,
        marks: t.marks
          ?.map((a) => ({
            ...a,
            stroke: list.findIndex((v) => v.i === a.stroke),
          }))
          .filter((a) => a.stroke >= 0),
        lifts: list.slice(0, -1).map((a) => t.lifts[a.i]),
        tempos: t.tempos
          .map((a) => ({
            ...a,
            stroke: list.findIndex((v) => v.i === a.stroke),
          }))
          .filter((a) => a.stroke >= 0),
      },
      index,
    );
  }

  const boundary = (f: number) => {
    point(f);
    play(false);
  };

  const currentLift = t.lifts[s];
  const activeLiftPreset =
    currentLift === undefined
      ? 0
      : liftPresets.findIndex((p, idx) => idx > 0 && p.ms === currentLift);

  return (
    <div className="author">
      <div className="workarea">
        <div className="editor-header">
          <div className="editor-header-left">
            <HoldDangerButton
              className={dirty ? "editor-back hold-pill" : "editor-back"}
              requireHold={dirty}
              title={dirty ? "1.5초 눌러 변경 버리고 나가기" : "돌아가기 (Esc)"}
              aria-label={dirty ? "변경 버리고 나가기" : "스튜디오로 돌아가기"}
              onConfirm={cancel}
            >
              <ArrowLeft />
              <span>{dirty ? "버리고 나가기" : "돌아가기"}</span>
            </HoldDangerButton>
            <div className="identity">
              <span lang={lang}>{doc.character}</span>
              <strong>{doc.romanization}</strong>
              <code>{doc.unicode}</code>
            </div>
          </div>
          <div className="editor-topbar">
          <div className="editor-group">
            <button
              type="button"
              className="editor-icon-btn"
              title="실행 취소 (Ctrl+Z)"
              aria-label="실행 취소"
              disabled={!cursor}
              onClick={() => jump(cursor - 1)}
            >
              <Undo2 />
            </button>
            <button
              type="button"
              className="editor-icon-btn"
              title="다시 실행 (Ctrl+Shift+Z)"
              aria-label="다시 실행"
              disabled={cursor === history.length - 1}
              onClick={() => jump(cursor + 1)}
            >
              <Redo2 />
            </button>
            <div className="editor-history-wrap" ref={historyRef}>
              <button
                type="button"
                className="editor-pill-btn"
                aria-expanded={historyOpen}
                aria-pressed={historyOpen}
                disabled={history.length <= 1}
                onClick={() => setHistoryOpen((v) => !v)}
              >
                <History />
                <span>이력</span>
                {history.length > 1 && (
                  <small className="editor-badge">{cursor + 1}</small>
                )}
              </button>
              {historyOpen && (
                <div className="editor-history-menu" role="menu">
                  {history.map((h, i) => (
                    <button
                      type="button"
                      key={i}
                      role="menuitemradio"
                      aria-checked={i === cursor}
                      aria-pressed={i === cursor}
                      onClick={() => jump(i)}
                    >
                      <span className="hist-step">{i + 1}</span>
                      <span>{h.name}</span>
                      {i === cursor && <Check className="hist-check" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <i className="editor-sep" />
          <div className="editor-group">
            <button
              type="button"
              className="editor-pill-btn"
              aria-pressed={raw}
              onClick={() => {
                overlay(!raw);
                play(false);
              }}
            >
              <Layers />
              <span>원본 비교</span>
            </button>
            {t.samples && (
              <button
                type="button"
                className="editor-pill-btn"
                aria-pressed={preview && compare}
                onClick={() => {
                  setCompare(true);
                  play(!preview || !compare);
                }}
              >
                <Columns2 />
                <span>리듬 비교</span>
              </button>
            )}
            <button
              type="button"
              className="editor-pill-btn"
              aria-pressed={preview && !compare}
              onClick={() => {
                setCompare(false);
                play(!preview || compare);
              }}
            >
              {preview && !compare ? <Pause /> : <Play />}
              <span>미리보기</span>
            </button>
          </div>
        </div>
        </div>

        {demo ? (
          compare && t.samples ? (
            <Comparison doc={demo} />
          ) : (
            <Demo doc={demo} guides={true} showPen={true} />
          )
        ) : (
          <svg
            viewBox="0 0 500 400"
            aria-label="획 경로 편집"
            onPointerMove={(e) => {
              if (handle.current < 0) return;
              const m = e.currentTarget.getScreenCTM()?.inverse();
              if (!m) return;
              const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
              const q = pts.slice();
              q[handle.current] = [
                Math.max(0, Math.min(500, p.x)),
                Math.max(0, Math.min(400, p.y)),
              ];
              setDrag(q);
            }}
            onPointerUp={() => {
              handle.current = -1;
              if (drag) route("곡선 조정", curve(drag));
            }}
            onPointerCancel={() => {
              handle.current = -1;
              setDrag(null);
            }}
          >
            {t.paths.map((d, i) => (
              <path
                key={i}
                d={d}
                fill="none"
                stroke="#ececf5"
                strokeWidth={style.width}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
            {raw &&
              doc.originalPaths.map((d, i) => (
                <path
                  key={i}
                  d={d}
                  fill="none"
                  stroke="#f58d4c"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                />
              ))}
            {t.paths.map((d, i) => (
              <path
                key={i}
                d={i === s && drag ? curve(drag) : d}
                fill="none"
                stroke={s === i ? "#5844d6" : "#aaa8be"}
                strokeWidth={s === i ? 2.4 : 4}
                onClick={() => choose(i)}
              />
            ))}
            {!multiSubpath &&
              pts.map(([x, y], i) => (
                <circle
                  key={i}
                  cx={x}
                  cy={y}
                  r={!i || i === pts.length - 1 ? 4.6 : 3.4}
                  fill={
                    !i ? "#3ba98c" : i === pts.length - 1 ? "#5544dc" : "white"
                  }
                  stroke="#5743cd"
                  strokeWidth="1.2"
                  onPointerDown={(e) => {
                    handle.current = i;
                    e.currentTarget.ownerSVGElement!.setPointerCapture(
                      e.pointerId,
                    );
                  }}
                />
              ))}
            {boundaries.map((f, i) => (
              <circle
                key={i}
                cx={at(f)[0]}
                cy={at(f)[1]}
                r="5"
                fill="#dc8b39"
                stroke="white"
                onClick={() => boundary(f)}
              />
            ))}
            {strokeMarks.map((a) => (
              <circle
                key={a.fraction}
                cx={at(a.fraction)[0]}
                cy={at(a.fraction)[1]}
                r="4"
                fill="#0e9f88"
                onClick={() => boundary(a.fraction)}
              />
            ))}
            <circle
              cx={at(u)[0]}
              cy={at(u)[1]}
              r="7"
              fill="none"
              stroke="#ff783e"
              strokeWidth="2"
              pointerEvents="none"
            />
          </svg>
        )}

        <div className="editor-dock" role="group" aria-label="획 선택">
          {t.paths.map((_, i) => (
            <button
              type="button"
              key={i}
              className="editor-stroke-card"
              aria-pressed={i === s}
              onClick={() => {
                choose(i);
                play(false);
                point(0.5);
              }}
            >
              <svg
                viewBox="40 30 420 340"
                aria-hidden="true"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="22"
              >
                {t.paths.map((d, j) => (
                  <path key={"bg" + j} d={d} stroke="#d6d8e1" />
                ))}
                <path d={t.paths[i]} stroke="currentColor" />
              </svg>
              <span>{i + 1}획</span>
            </button>
          ))}
        </div>
      </div>

      <aside className="editor-panel" aria-label="획 편집 도구">
        <div className="editor-panel-head">
          <span>획 편집</span>
        </div>
        <div className="editor-body">
          <section className="editor-section">
            <div className="editor-section-head">
              <h3>획 구성</h3>
              <span className="editor-counter">
                {s + 1} / {t.paths.length}획
              </span>
            </div>
            <div className="editor-grid">
              <button
                type="button"
                className="editor-action"
                disabled={!s}
                onClick={() => restructure("left")}
              >
                <ArrowLeft />
                순서 앞으로
              </button>
              <button
                type="button"
                className="editor-action"
                disabled={last}
                onClick={() => restructure("right")}
              >
                <ArrowRight />
                순서 뒤로
              </button>
              <button
                type="button"
                className="editor-action"
                disabled={multiSubpath}
                onClick={() =>
                  route("방향 반전", reverseExactPath(line), true)
                }
              >
                <ArrowLeftRight />
                방향 반전
              </button>
              <button
                type="button"
                className="editor-action"
                disabled={
                  multiSubpath || t.paths.length >= 128 || path.length < 3
                }
                onClick={() => restructure("split")}
              >
                <Scissors />
                여기서 분리
              </button>
              <button
                type="button"
                className="editor-action"
                disabled={last || multiSubpath}
                onClick={() => restructure("merge")}
              >
                <Combine />
                다음 획 합치기
              </button>
              <HoldDangerButton
                className="editor-action hold-pill"
                title="1.5초 눌러 획 삭제"
                aria-label="획 삭제"
                disabled={t.paths.length === 1}
                onConfirm={() => restructure("delete")}
              >
                <Trash2 />
                획 삭제
              </HoldDangerButton>
            </div>
          </section>

          <section className="editor-section">
            <div className="editor-section-head">
              <h3>지점 · 학습 단계</h3>
              <span className="point-pill">{Math.round(u * 100)}%</span>
            </div>
            <div className="point-slider">
              <div className="point-rail" aria-hidden="true">
                <span className="point-fill" style={{ width: u * 100 + "%" }} />
                {boundaries.map((f, i) => (
                  <i
                    key={"b" + i}
                    className="point-dot boundary-dot"
                    style={{ left: f * 100 + "%" }}
                  />
                ))}
                {strokeMarks.map((a) => (
                  <i
                    key={"m" + a.fraction}
                    className="point-dot mark-dot"
                    style={{ left: a.fraction * 100 + "%" }}
                  />
                ))}
                <b className="point-thumb" style={{ left: u * 100 + "%" }} />
              </div>
              <input
                type="range"
                aria-label="획 위 지점 선택"
                min=".01"
                max=".99"
                step=".001"
                value={u}
                onChange={(e) => boundary(+e.target.value)}
              />
            </div>

            {boundaries.length > 0 && (
              <div className="editor-chips" role="group" aria-label="단계 경계">
                {boundaries.map((v, i) => (
                  <button
                    type="button"
                    key={i}
                    className="editor-chip boundary-chip"
                    aria-pressed={selected === i}
                    onClick={() => boundary(v)}
                  >
                    <i />
                    {Math.round(v * 100)}%
                  </button>
                ))}
              </div>
            )}

            <div className="editor-grid">
              {selected >= 0 ? (
                <HoldDangerButton
                  className="editor-action editor-span2 hold-pill"
                  title="1.5초 눌러 선택한 단계 경계 삭제"
                  onConfirm={() =>
                    changePhase(
                      boundaries.filter((_, i) => i !== selected),
                      "단계 경계 삭제",
                    )
                  }
                >
                  <Trash2 />
                  선택한 경계 삭제
                </HoldDangerButton>
              ) : (
                <>
                  <button
                    type="button"
                    className="editor-action"
                    onClick={() =>
                      changePhase([...boundaries, u], "단계 나누기")
                    }
                  >
                    <Plus />
                    단계 나누기
                  </button>
                  <button
                    type="button"
                    className="editor-action"
                    disabled={nearest < 0}
                    onClick={() =>
                      changePhase(
                        boundaries.map((v, i) => (i === nearest ? u : v)),
                        "단계 경계 이동",
                      )
                    }
                  >
                    <MoveHorizontal />
                    경계 옮기기
                  </button>
                </>
              )}
            </div>

            {!last && (
              <label className="editor-switch-row">
                <span>다음 획과 같은 단계로 묶기</span>
                <Switch
                  checked={t.joinAfter.includes(s)}
                  onCheckedChange={(checked) =>
                    apply("단계 묶기", {
                      joinAfter: checked
                        ? [...t.joinAfter, s]
                        : t.joinAfter.filter((i) => i !== s),
                    })
                  }
                />
              </label>
            )}
          </section>

          <section className="editor-section">
            <div className="editor-section-head">
              <h3>속도 · 움직임</h3>
            </div>

            {t.samples && (
              <label className="editor-switch-row">
                <span>내 필기 리듬 사용</span>
                <Switch
                  checked={!!t.recorded}
                  onCheckedChange={(checked) =>
                    apply("필기 리듬", { recorded: checked })
                  }
                />
              </label>
            )}

            <div className="editor-row">
              <span>현재 구간 속도</span>
              <div className="choices" role="group" aria-label="구간 속도">
                {[0.5, 0.75, 1].map((factor, i) => (
                  <button
                    type="button"
                    key={factor}
                    title={["아주 느리게", "느리게", "기본"][i]}
                    aria-label={["아주 느리게", "느리게", "기본"][i]}
                    aria-pressed={tempo === factor}
                    onClick={() =>
                      apply("구간 속도", {
                        tempos: [...t.tempos, { stroke: s, from, to, factor }],
                      })
                    }
                  >
                    <svg
                      viewBox="0 0 28 22"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    >
                      {Array.from({ length: i + 1 }, (_, idx) => (
                        <path
                          key={idx}
                          d={
                            "M3 " +
                            (13 - 3 * i + idx * 6) +
                            " q4 -5 10 -3 t12 -2"
                          }
                        />
                      ))}
                    </svg>
                  </button>
                ))}
              </div>
            </div>

            {!t.recorded && (
              <div className="editor-subblock">
                <div className="editor-row">
                  <span>감속 지점</span>
                  <button
                    type="button"
                    className="editor-chip-add"
                    disabled={strokeMarks.some(
                      (a) => Math.abs(a.fraction - u) < 0.012,
                    )}
                    onClick={() =>
                      apply("감속 지점 추가", {
                        marks: [...(t.marks ?? []), { stroke: s, fraction: u }],
                      })
                    }
                  >
                    <Plus />
                    {Math.round(u * 100)}% 추가
                  </button>
                </div>
                {strokeMarks.length > 0 && (
                  <div className="editor-chips">
                    {strokeMarks.map((a) => (
                      <button
                        type="button"
                        key={a.fraction}
                        className="editor-chip mark-chip"
                        title="감속 지점 삭제"
                        onClick={() =>
                          apply("감속 지점 삭제", {
                            marks: t.marks?.filter((m) => m !== a),
                          })
                        }
                      >
                        <i />
                        {Math.round(a.fraction * 100)}%
                        <X />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {!last && (
              <div className="editor-subblock">
                <div className="editor-row">
                  <span>다음 획 이동 간격</span>
                  {currentLift !== undefined && activeLiftPreset < 0 && (
                    <small className="editor-counter">{currentLift}ms</small>
                  )}
                </div>
                <div
                  className="editor-seg"
                  role="group"
                  aria-label="다음 획 이동 간격"
                >
                  {liftPresets.map((preset, idx) => (
                    <button
                      type="button"
                      key={preset.label}
                      aria-pressed={activeLiftPreset === idx}
                      onClick={() => {
                        const lifts = t.lifts.slice();
                        if (preset.ms === undefined) {
                          delete lifts[s];
                        } else {
                          lifts[s] = preset.ms;
                        }
                        if (lifts[s] !== t.lifts[s])
                          apply("펜 이동 간격", { lifts });
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>

        <div className="editor-footer">
          <HoldDangerButton
            className={
              dirty ? "editor-footer-btn hold-pill" : "editor-footer-btn"
            }
            requireHold={dirty}
            title={dirty ? "1.5초 눌러 변경 버리기" : "취소"}
            onConfirm={cancel}
          >
            <X />
            {dirty ? "변경 버리기" : "취소"}
          </HoldDangerButton>
          <button
            type="button"
            className="editor-footer-btn editor-save"
            disabled={busy}
            onClick={async () => {
              lock(true);
              try {
                await save(saved());
              } finally {
                lock(false);
              }
            }}
          >
            <Check />새 버전 저장
          </button>
        </div>
      </aside>
    </div>
  );
}
