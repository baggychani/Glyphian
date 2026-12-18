import { useMemo, useEffect, useState, useCallback, useRef } from "react";
import {
  ChevronLeft,
  ChevronRight,
  PenLine,
  SlidersHorizontal,
  Languages,
  Maximize,
  Minimize,
  Minus,
  ZoomIn,
} from "lucide-react";
import type { Script, Letter, StyleSpec, GlyphDocument } from "./engine/model";
import { outline, type Face } from "./engine/fonts";
import { prepare, asTake } from "./engine/document";
import { loadFile, download, downloadSvg } from "./engine/files";
import { addPack, primary, savePack } from "./data/scripts";
import { Picker } from "./Picker";
import { Editor } from "./Editor";
import { Spline } from "lucide-react";
type Tab = string;
import { Library, Inspector } from "./Panels";
import { Files, VersionSwitch } from "./Versions";
import { WritingBoard } from "./WritingBoard";
import { takesFor } from "./engine/takes";
import { type Take } from "./engine/ink";
import { Transport } from "./Transport";
import { Stage } from "./Stage";
import { adjacent } from "./engine/motion";
import {
  defaults,
  restoreSpeed,
  nearestWeight,
  type Style,
  type Selection,
} from "./engine/selection";

function read(key: string) {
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
const compact = window.matchMedia("(max-width: 960px)");
type Catalog = { faces: Face[]; scripts: Script[] };
export default function App({ initial }: { initial: Catalog }) {
  const [catalog, setCatalog] = useState(initial);
  const [id, setId] = useState(() => {
    try {
      return localStorage.getItem("glyphian:script");
    } catch {
      return null;
    }
  });
  const script = catalog.scripts.find((s) => s.id === id) ?? primary;
  const [imported, setImport] = useState<Take>();
  const change = (s: Script, t?: Take) => {
    setId(s.id);
    setImport(t);
    try {
      localStorage.setItem("glyphian:script", s.id);
    } catch {}
  };
  return (
    <Studio
      key={script.id}
      {...catalog}
      {...{ script, change, imported, setCatalog }}
    />
  );
}
function Studio({
  faces,
  scripts,
  script,
  change,
  imported,
  setCatalog,
}: Catalog & {
  script: Script;
  change: (s: Script, t?: Take) => void;
  imported?: Take;
  setCatalog: (c: Catalog) => void;
}) {
  const key =
    script.id === primary.id
      ? "glyphian:studio:2"
      : "glyphian:studio:2:" + script.id;
  const saved = useMemo(() => read(key), [key]);
  const letters = script.letters,
    first = letters.find((l) => l.char === script.first) ?? letters[0];
  const tabOf = (l: Letter) => script.tabs[l.group];
  const [letter, setLetter] = useState<Letter>(
    letters.find((l) => l.char === (imported?.char ?? saved.char)) ?? first,
  );
  const [style, setStyle] = useState<Style>({
    ...defaults,
    ...saved.style,
    weight: nearestWeight(saved.style?.weight),
    ...(imported?.document
      ? {
          ink: imported.document.style.ink,
          weight: nearestWeight(imported.document.style.width),
        }
      : {}),
    mode: "center",
    // Ignore the former auto-saved rightmost default on the first upgrade.
    speed: restoreSpeed(
      imported?.document?.style.speed ??
        (saved.speedVersion === 2 ? saved.style?.speed : undefined),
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
  const [board, setWriting] = useState(false);
  const [editing, edit] = useState(false);
  const writing = board || editing;
  const [takes, setTakes] = useState<Take[]>(imported ? [imported] : []);
  const [picked, pick] = useState<Record<string, string>>({
    ...saved.picked,
    ...(imported ? { [imported.char]: imported.id } : {}),
  });
  const [variantMap, setVariantMap] = useState<Record<string, string>>(
    saved.variants ?? {},
  );
  const [error, report] = useState("");
  const items = takes.filter(
    (t) => t.char === letter.char && (t.script ?? primary.id) === script.id,
  );
  const active = items.find((t) => t.id === picked[letter.char]);
  const variants = letter.variants;
  const variantId =
    variants?.find((v) => v.id === variantMap[letter.char])?.id ??
    variants?.[0]?.id ??
    "";
  const activeVariant = variants?.find((v) => v.id === variantId);
  const baseLetter = useMemo<Letter>(
    () =>
      activeVariant
        ? {
            ...letter,
            paths: activeVariant.paths,
            phaseEnds: activeVariant.phaseEnds,
            joinAfter: activeVariant.joinAfter,
            previewBox: activeVariant.previewBox ?? letter.previewBox,
          }
        : letter,
    [letter, activeVariant],
  );
  const face = faces.find((f) => f.id === script.fontId) ?? faces[0];
  const spec: StyleSpec = {
    ink: style.ink,
    width: style.weight,
    speed: style.speed,
    mode: "center",
  };
  const font = useMemo(
    () =>
      active?.document?.font ??
      letter.doc?.font ??
      outline(face, letter.char, 460),
    [face, letter, active],
  );
  const source = active ?? (letter.doc ? asTake(letter.doc) : undefined);
  const doc = useMemo(
    () => prepare(script, baseLetter, font, spec, source),
    [script, baseLetter, font, active],
  );
  const shown = useMemo(
    () => ({
      ...baseLetter,
      doc,
      paths: doc.paths,
      phaseEnds: doc.phaseEnds,
      joinAfter: doc.joinAfter,
      previewBox: active && !doc.route ? "0 0 500 400" : baseLetter.previewBox,
    }),
    [doc, baseLetter, active],
  );
  useEffect(() => {
    let current = true;
    takesFor(letter.char)
      .then((list) => {
        if (current) setTakes(list);
      })
      .catch(() => report("저장한 필기를 열 수 없습니다."));
    return () => {
      current = false;
    };
  }, [letter]);
  function switchTake(t?: Take) {
    pick((prev) => ({ ...prev, [t?.char ?? letter.char]: t?.id ?? "" }));
    select(null);
    hide([]);
    setZoom(100);
  }
  function selectVariant(id: string) {
    setVariantMap((prev) => ({ ...prev, [letter.char]: id }));
    select(null);
    hide([]);
  }
  async function storeTake(t: Take) {
    try {
      const list = await takesFor(t.char, { add: t });
      setTakes(list);
      switchTake(t);
      setWriting(false);
      edit(false);
      report("");
      return true;
    } catch {
      report("필기를 저장할 수 없습니다. 브라우저 저장 공간을 확인해 주세요.");
      return false;
    }
  }
  async function removeTake(t: Take) {
    try {
      const list = await takesFor(t.char, { remove: t.id });
      setTakes(list);
      if (active?.id === t.id) switchTake();
    } catch {
      report("이 버전을 삭제할 수 없습니다.");
    }
  }
  async function upload(file: File) {
    try {
      const text = await file.text(),
        take = loadFile(
          text,
          primary.letters.map((l) => l.char),
        );
      const id = take.script ?? primary.id;
      const all = take.document ? addPack(scripts, take.document) : scripts;
      const system = all.find((s) => s.id === id)!;
      const target = system.letters.find((l) => l.char === take.char)!;
      if (all !== scripts) {
        await savePack(take.document!);
        setCatalog({ faces, scripts: all });
      }
      if (id !== script.id) {
        await takesFor(take.char, { add: take });
        change(system, take);
        return;
      }
      const { style: pen } = JSON.parse(text);
      if (await storeTake(take)) {
        choose(target);
        setQuery("");
        if (
          /^#[a-f0-9]{6}$/i.test(pen?.ink) &&
          Number.isFinite(pen.width) &&
          pen.width >= 4 &&
          pen.width <= 36
        )
          update({ ink: pen.ink, weight: nearestWeight(pen.width) });
      }
    } catch {
      report("불러올 수 없는 파일입니다. Glyphian JSON을 확인해 주세요.");
    }
  }
  const playback = useRef<(() => void) | null>(null);
  const showLeft =
    !writing && !focus && (small ? drawer === "left" : !collapsed);
  const showRight =
    !writing && !focus && (small ? drawer === "right" : inspect);
  const q = query.trim().normalize("NFC").toLowerCase();
  const matches = letters
    .filter(
      (l) =>
        !q ||
        [l.char, l.name, l.code, l.family].some((s) =>
          s.normalize("NFC").toLowerCase().includes(q),
        ),
    )
    .filter((l) => query.trim() || tabOf(l) === tab);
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
          picked,
          variants: variantMap,
          collapsed,
          inspect,
        }),
      );
    } catch {}
  }, [letter, style, collapsed, inspect, picked, variantMap]);
  useEffect(() => {
    if (writing) return;
    function shortcut(e: KeyboardEvent) {
      const target = e.target;
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.isComposing ||
        !(target instanceof HTMLElement) ||
        target.isContentEditable ||
        target.closest(
          "textarea,select,[role=textbox],input:not([type=range],[type=color],[type=checkbox],[type=button])",
        ) ||
        document.querySelector('[role="dialog"],[role="alertdialog"]')
      )
        return;
      // Capture both edges before switches and buttons synthesize a click.
      if (e.code === "Space" || e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
        if (e.type === "keydown" && !e.repeat) playback.current?.();
      } else if (
        e.type === "keydown" &&
        !e.repeat &&
        (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
        !target.closest("input,[role=switch],[role=slider]")
      ) {
        e.preventDefault();
        next(e.key === "ArrowLeft" ? -1 : 1);
      }
    }
    window.addEventListener("keydown", shortcut, true);
    window.addEventListener("keyup", shortcut, true);
    return () => {
      window.removeEventListener("keydown", shortcut, true);
      window.removeEventListener("keyup", shortcut, true);
    };
  });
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
    <div
      style={
        {
          "--glyph-font": face.family,
        } as React.CSSProperties
      }
      className={"workspace" + (focus ? " focus-only" : "")}
      onClick={(event) => {
        // Release pointer focus without disturbing Tab/Enter navigation.
        const control = document.activeElement;
        if (
          event.detail &&
          control instanceof HTMLElement &&
          control.matches(
            ".library button, .inspector button, .inspector [role=switch], .variant-switch button",
          ) &&
          control.contains(event.target as Node)
        )
          control.blur();
      }}
    >
      {small && (
        <button
          className="shade"
          inert={!drawer}
          aria-label="패널 닫기"
          onClick={() => openDrawer("")}
        />
      )}
      <Library
        script={script}
        picker={<Picker {...{ scripts, script, change }} />}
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
        {!writing && !focus && (!small || !drawer || drawer === "left") && (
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
        {!writing && !focus && (!small || !drawer || drawer === "right") && (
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
        {!editing && (
          <div className="tools">
            <div
              className="identity"
              data-composite={letter.code.includes(" ")}
            >
              <span lang={script.lang}>{letter.char}</span>
              {letter.name && <strong>{letter.name}</strong>}
              <code title={letter.code}>{letter.code}</code>
              {doc.paths.length > 0 &&
                !active &&
                !writing &&
                doc.verification === "inferred-order" && (
                  <span
                    className="inferred"
                    title="자형을 바탕으로 추정한 순서입니다."
                  >
                    획순 추정
                  </span>
                )}
            </div>
            {writing ? (
              <div className="writing-badge">
                <PenLine />내 필기
              </div>
            ) : (
              <>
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
                {!focus && (
                  <VersionSwitch
                    key={letter.char}
                    base={baseLetter}
                    items={items}
                    active={active}
                    choose={switchTake}
                    write={() => {
                      setWriting(true);
                      openDrawer("");
                      report("");
                    }}
                    remove={removeTake}
                  />
                )}
                {!focus && (
                  <button
                    className="icon edit-toggle"
                    disabled={!doc.paths.length}
                    title="획 편집"
                    aria-label="획 편집"
                    onClick={() => {
                      edit(true);
                      openDrawer("");
                    }}
                  >
                    <Spline />
                  </button>
                )}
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
                    <button
                      aria-label="확대율 초기화"
                      onClick={() => setZoom(100)}
                    >
                      {zoom}%
                    </button>
                    <button
                      className="icon"
                      aria-label="확대"
                      disabled={zoom >= 150}
                      onClick={() => setZoom(zoom + 10)}
                    >
                      <ZoomIn />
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
                    <Files
                      animated={!!doc.paths.length}
                      svg={
                        doc.paths.length || letter.staticPaths?.length
                          ? () =>
                              downloadSvg(
                                { ...doc, style: spec },
                                doc.paths.length
                                  ? doc.paths
                                  : letter.staticPaths!,
                              )
                          : undefined
                      }
                      download={(html) =>
                        !doc.paths.length
                          ? report("먼저 필기를 저장하세요.")
                          : download({ ...doc, style: spec }, !!html).catch(
                              () => report("파일을 만들 수 없습니다."),
                            )
                      }
                      upload={upload}
                    />
                  )}
                </div>
              </>
            )}
          </div>
        )}
        {error && (
          <button className="ink-error" role="alert" onClick={() => report("")}>
            {error} ×
          </button>
        )}
        {editing ? (
          <Editor
            doc={doc}
            lang={script.lang}
            style={spec}
            save={(d) => storeTake(asTake(d))}
            cancel={() => edit(false)}
          />
        ) : board ? (
          <WritingBoard
            prepare={(t) => prepare(script, baseLetter, font, spec, t)}
            letter={baseLetter}
            style={style}
            save={async (take) => {
              await storeTake(take);
            }}
            cancel={() => {
              setWriting(false);
              report("");
            }}
          />
        ) : !doc.paths.length && letter.evidence === "catalog" ? (
          <Stage
            letter={shown}
            style={style}
            zoom={zoom}
            hidden={hidden}
            lengths={doc.lengths}
            selection={null}
            progress={1}
          />
        ) : !doc.paths.length ? (
          <div className="stage">
            <button
              className="script-trigger"
              style={{ width: "auto" }}
              onClick={() => setWriting(true)}
            >
              직접 필기
            </button>
          </div>
        ) : (
          <Transport
            key={
              (active?.id ?? letter.char + ":" + variantId) +
              ":" +
              font.id +
              ":" +
              font.weight
            }
            letter={shown}
            variants={
              !active && variants && variants.length > 1 ? variants : undefined
            }
            variantId={variantId}
            onVariant={selectVariant}
            {...{ style, zoom, selection, select, hidden, playback, update }}
            reveal={reveal}
          />
        )}
      </main>
      <Inspector
        open={showRight}
        letter={shown}
        {...{ style, update, hidden, select, selection }}
        toggle={(i) =>
          hide((old) =>
            old.includes(i) ? old.filter((j) => j !== i) : [...old, i],
          )
        }
      />
    </div>
  );
}
