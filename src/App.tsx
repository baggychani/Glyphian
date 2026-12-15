import { useEffect, useState, useCallback } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  SlidersHorizontal,
  Languages,
  Maximize,
  Minimize,
  Minus,
  Plus,
} from "lucide-react";
import {
  letters,
  first,
  searchLetters,
  tabOf,
  type Tab,
  type Letter,
} from "./data/sinhala";
import { Library, Inspector } from "./Panels";
import { Transport } from "./Transport";
import { adjacent } from "./engine/motion";
import {
  defaults,
  restoreSpeed,
  type Style,
  type Selection,
} from "./engine/selection";

const key = "glyphian:studio:2";
function read() {
  try {
    const data = localStorage.getItem(key);
    if (data) return JSON.parse(data) ?? {};
    const prior = JSON.parse(localStorage.getItem("glyphian:studio:1") ?? "{}");
    return {
      char: prior.char,
      style: {
        ink: prior.style?.ink ?? defaults.ink,
        weight: prior.style?.weight ?? defaults.weight,
      },
    };
  } catch {
    return {};
  }
}
const saved = read();
function exportDraft(letter: Letter, style: Style) {
  const data = {
    format: "glyphian-draft-v1",
    script: "Sinhala",
    character: letter.char,
    romanization: letter.name,
    unicode: letter.code,
    verification: "draft",
    method: letter.traced ? "font-centreline-trace" : "hand-drawn",
    reference: letter.fsiPage
      ? { title: "Sinhala: Basic Course, Module 1", pdfPage: letter.fsiPage }
      : letter.page
        ? { title: "Akuru Nuwana 2", printedPage: letter.page }
        : null,
    viewBox: [0, 0, 500, 400],
    paths: letter.paths,
    phaseEnds: letter.phaseEnds,
    style: { ink: style.ink, width: style.weight },
  };
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "Glyphian-" + letter.code + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const compact = window.matchMedia("(max-width: 960px)");
export default function App() {
  const [letter, setLetter] = useState<Letter>(
    letters.find((l) => l.char === saved.char) ?? first,
  );
  const [style, setStyle] = useState<Style>({
    ...defaults,
    ...saved.style,
    // Ignore the former auto-saved rightmost default on the first upgrade.
    speed: restoreSpeed(
      saved.speedVersion === 2 ? saved.style?.speed : undefined,
    ),
  });
  const [tab, setTab] = useState<Tab>(tabOf(letter));
  const [query, setQuery] = useState("");
  const [small, shrink] = useState(compact.matches);
  const [collapsed, collapse] = useState<boolean>(saved.collapsed ?? false);
  const [inspect, openInspector] = useState<boolean>(saved.inspect ?? false);
  const [drawer, openDrawer] = useState("");
  const [focus, expand] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [selection, select] = useState<Selection>(null);
  const [hidden, hide] = useState<number[]>([]);
  const reveal = useCallback(() => hide((old) => (old.length ? [] : old)), []);
  const showLeft = !focus && (small ? drawer === "left" : !collapsed);
  const showRight = !focus && (small ? drawer === "right" : inspect);
  const matches = searchLetters(query).filter(
    (l) => query.trim() || tabOf(l) === tab,
  );
  function update(v: Partial<Style>) {
    setStyle((old) => ({ ...old, ...v }));
  }
  function choose(l: Letter) {
    if (l !== letter) {
      select(null);
      hide([]);
      setLetter(l);
    }
    setTab(tabOf(l));
    openDrawer("");
  }
  function changeTab(t: Tab) {
    setQuery("");
    setTab(t);
  }

  function next(n: number) {
    if (!matches.length) return;
    const index = matches.indexOf(letter);
    choose(
      matches[
        index < 0
          ? n > 0
            ? 0
            : matches.length - 1
          : adjacent(index, n, matches.length)
      ],
    );
  }
  function reset() {
    setStyle(defaults);
    hide([]);
    select(null);
    setZoom(100);
    changeTab(tabOf(letter));
    openInspector(false);
    collapse(false);
  }
  useEffect(() => {
    try {
      localStorage.setItem(
        key,
        JSON.stringify({
          char: letter.char,
          style,
          speedVersion: 2,
          collapsed,
          inspect,
        }),
      );
    } catch {}
  }, [letter, style, collapsed, inspect]);
  useEffect(() => {
    const resize = () => {
      shrink(compact.matches);
      openDrawer("");
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[role=dialog]")) {
        openDrawer("");
        expand(false);
      }
    };
    compact.addEventListener("change", resize);
    window.addEventListener("keydown", escape);
    return () => {
      compact.removeEventListener("change", resize);
      window.removeEventListener("keydown", escape);
    };
  }, []);
  return (
    <div className={"workspace" + (focus ? " focus-only" : "")}>
      {small && (
        <button
          className="shade"
          inert={!drawer}
          aria-label="패널 닫기"
          onClick={() => openDrawer("")}
        />
      )}
      <Library
        open={showLeft}
        {...{
          matches,
          letter,
          tab,
          changeTab,
          query,
          choose,
          reset,
          style,
          update,
        }}
        setQuery={setQuery}
      />
      <main>
        {!focus && (!small || !drawer || drawer === "left") && (
          <button
            className="grip library-grip"
            aria-expanded={showLeft}
            aria-label={showLeft ? "목록 접기" : "문자 목록 열기"}
            title={showLeft ? "목록 접기" : "문자 목록 열기"}
            onClick={() =>
              small ? openDrawer(showLeft ? "" : "left") : collapse(!collapsed)
            }
          >
            <Languages className="panel-symbol" />
            <ChevronRight className="fold" />
          </button>
        )}
        {!focus && (!small || !drawer || drawer === "right") && (
          <button
            className="grip inspector-grip"
            aria-expanded={showRight}
            aria-label={showRight ? "속성 닫기" : "속성 열기"}
            title={showRight ? "속성 닫기" : "속성 열기"}
            onClick={() =>
              small
                ? openDrawer(showRight ? "" : "right")
                : openInspector(!inspect)
            }
          >
            <SlidersHorizontal className="panel-symbol" />
            <ChevronLeft className="fold" />
          </button>
        )}
        <div className="tools">
          <div className="identity">
            <span lang="si">{letter.char}</span>
            <strong>{letter.name}</strong>
            <code>{letter.code}</code>
          </div>
          <div className="browse">
            <button
              className="icon"
              title="이전 문자"
              aria-label="이전 문자"
              disabled={
                !matches.length ||
                (matches.length === 1 && matches[0] === letter)
              }
              onClick={() => next(-1)}
            >
              <ChevronLeft />
            </button>
            <button
              className="icon"
              title="다음 문자"
              aria-label="다음 문자"
              disabled={
                !matches.length ||
                (matches.length === 1 && matches[0] === letter)
              }
              onClick={() => next(1)}
            >
              <ChevronRight />
            </button>
          </div>
          <div className="tools-right">
            <div className="zoom">
              <button
                className="icon"
                aria-label="축소"
                disabled={zoom <= 50}
                onClick={() => setZoom(zoom - 10)}
              >
                <Minus />
              </button>
              <button aria-label="확대율 초기화" onClick={() => setZoom(100)}>
                {zoom}%
              </button>
              <button
                className="icon"
                aria-label="확대"
                disabled={zoom >= 150}
                onClick={() => setZoom(zoom + 10)}
              >
                <Plus />
              </button>
            </div>
            <button
              className="icon"
              title="집중 모드 (Esc)"
              aria-label={focus ? "집중 모드 종료" : "집중 모드"}
              onClick={() => {
                expand(!focus);
                openDrawer("");
              }}
            >
              {focus ? <Minimize /> : <Maximize />}
            </button>
            {!focus && (
              <button
                className="icon"
                title="JSON 내보내기"
                aria-label="내보내기"
                onClick={() => exportDraft(letter, style)}
                disabled={!letter.paths.length}
              >
                <Download />
              </button>
            )}
          </div>
        </div>
        <Transport
          key={letter.char}
          {...{ letter, style, zoom, selection, select, hidden, next, update }}
          reveal={reveal}
        />
      </main>
      <Inspector
        open={showRight}
        {...{ letter, style, update, hidden, select, selection }}
        toggle={(i) =>
          hide((old) =>
            old.includes(i) ? old.filter((j) => j !== i) : [...old, i],
          )
        }
      />
    </div>
  );
}
