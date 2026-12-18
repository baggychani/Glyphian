import { useEffect, useRef } from "react";
import {
  Eye,
  EyeOff,
  Search,
  Settings2,
  SlidersHorizontal,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import type { Letter, Script } from "./engine/model";
import type { CSSProperties, ReactNode } from "react";
type Tab = string;
import { Preview } from "./Stage";
import { HoldDangerButton } from "./HoldDangerButton";
import {
  widths,
  wholeStroke,
  type Selection,
  type Style,
} from "./engine/selection";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
type Display = {
  open: boolean;
  style: Style;
  update: (v: Partial<Style>) => void;
};
export function Library({
  script,
  picker,
  open,
  matches,
  letter,
  tab,
  changeTab,
  query,
  setQuery,
  choose,
  reset,
  style: s,
  update,
}: Display & {
  script: Script;
  picker: ReactNode;
  matches: Letter[];
  letter: Letter;
  tab: Tab;
  changeTab: (tab: Tab) => void;
  query: string;
  setQuery: (q: string) => void;
  choose: (l: Letter) => void;
  reset: () => void;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroll.current?.scrollTo(0, 0);
  }, [query, tab]);
  useEffect(() => {
    const panel = scroll.current;
    const target = panel?.querySelector<HTMLButtonElement>(
      "[aria-current=true]",
    );
    if (target && panel) {
      const bounds = panel.getBoundingClientRect(),
        box = target.getBoundingClientRect();
      if (box.top < bounds.top || box.bottom > bounds.bottom)
        target.scrollIntoView({ block: "center" });
    }
  }, [letter, tab]);

  return (
    <aside inert={!open} className="library" aria-label={script.label}>
      <div className="brand">
        <img src="/icon-128.png" alt="" />
        Glyphian
      </div>
      <div className="library-controls">
        {picker}
        <label className="search">
          <Search />
          <input
            type="search"
            placeholder="문자, 로마자, 유니코드 검색"
            aria-label="문자 검색"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div
          className="tabs"
          style={
            {
              "--count": script.tabs.length,
              "--index": script.tabs.indexOf(tab),
            } as CSSProperties
          }
          data-tab={tab}
          data-search={!!query.trim()}
        >
          {script.tabs.map((name, i) => (
            <button
              key={name}
              aria-pressed={!query.trim() && tab === name}
              onClick={() => changeTab(name)}
            >
              {name}
              <small>
                {script.letters.filter((l) => l.group === i).length}
              </small>
            </button>
          ))}
        </div>
      </div>
      <div
        className="families"
        ref={scroll}
        key={tab}
        data-tab={tab}
        data-script={script.id}
      >
        {[...new Set(script.letters.map((l) => l.family))].map((name) => {
          const subset = matches.filter((l) => l.family === name);
          if (!subset.length) return null;
          const columns = script.columns[subset[0].group] ?? 5;
          const vowels = columns === 4;
          return (
            <section key={name}>
              <div
                style={{
                  gridTemplateColumns: "repeat(" + columns + ",minmax(0,1fr))",
                }}
                className={"tiles " + (vowels ? "vowels" : "")}
              >
                {subset.map((l) => (
                  <button
                    key={l.char}
                    aria-current={l === letter}
                    aria-label={l.char + " " + l.name}
                    title={l.code}
                    onClick={() => choose(l)}
                  >
                    <span lang={script.lang} className={l.wide ? "wide" : ""}>
                      {l.char}
                    </span>
                    {l.name && <span className="roman">{l.name}</span>}
                  </button>
                ))}
              </div>
            </section>
          );
        })}
        {!matches.length && (
          <div className="empty">
            일치하는 문자가 없습니다.
            <button onClick={() => setQuery("")}>검색 지우기</button>
          </div>
        )}
      </div>
      <div className="library-foot">
        <Dialog>
          <DialogTrigger className="icon" aria-label="설정" title="설정">
            <Settings2 />
          </DialogTrigger>
          <DialogContent className="preferences">
            <DialogTitle>화면 설정</DialogTitle>
            <DialogDescription>
              선택한 문자와 보기 설정은 이 브라우저에 저장됩니다.
            </DialogDescription>
            <label className="option">
              캔버스 점 격자
              <Switch
                checked={s.dots}
                onCheckedChange={(dots) => update({ dots })}
              />
            </label>
            <p>
              스페이스바로 재생하거나 멈추고, 좌우 방향키로 문자를 바꿉니다.
              단계 버튼을 선택하면 해당 구간을 다시 볼 수 있습니다.
            </p>
            <HoldDangerButton
              className="reset"
              title="1.5초 눌러 초기화"
              onConfirm={reset}
            >
              화면 설정 초기화
            </HoldDangerButton>
          </DialogContent>
        </Dialog>
      </div>
    </aside>
  );
}
export function Inspector({
  open,
  letter,
  style: s,
  update,
  hidden,
  select,
  selection,
  toggle,
}: Display & {
  letter: Letter;
  hidden: number[];
  select: (part: Selection) => void;
  selection: Selection;
  toggle: (i: number) => void;
}) {
  const catalogOnly = letter.evidence === "catalog" && !letter.paths.length;
  return (
    <aside inert={!open} className="inspector" aria-label="속성">
      <div className="inspector-title">
        <SlidersHorizontal aria-hidden="true" />
        속성
      </div>
      {!catalogOnly && (
        <section>
          <h3>획 목록</h3>
          {letter.paths.map((d, i) => (
            <div className="strokeRow" key={d}>
              <button
                aria-pressed={
                  !!selection &&
                  i >= selection.stroke &&
                  i <= (selection.lastStroke ?? selection.stroke)
                }
                onClick={() => select(wholeStroke(i))}
              >
                <Preview letter={letter} selection={wholeStroke(i)} />
                {i + 1}획
              </button>
              <button
                className="icon"
                aria-label={
                  i + 1 + "획 " + (hidden.includes(i) ? "표시" : "숨기기")
                }
                onClick={() => toggle(i)}
              >
                {hidden.includes(i) ? <EyeOff /> : <Eye />}
              </button>
            </div>
          ))}
          {!letter.paths.length && <p>등록된 획이 없습니다.</p>}
        </section>
      )}
      <section>
        <h3>선 스타일</h3>
        <label className="option">
          색상
          <span className="swatch">
            <i style={{ background: s.ink }} />
            {s.ink.toUpperCase()}
            <input
              type="color"
              aria-label="선 색상"
              value={s.ink}
              onChange={(e) => update({ ink: e.target.value })}
            />
          </span>
        </label>
        {(!catalogOnly || !!letter.staticPaths?.length) && (
          <div className="option">
            굵기
            <div className="choices" role="group" aria-label="선 굵기">
              {widths.map((weight, i) => (
                <button
                  key={weight}
                  title={["가늘게", "보통", "굵게"][i]}
                  aria-label={["가늘게", "보통", "굵게"][i]}
                  aria-pressed={s.weight === weight}
                  onClick={() => update({ weight })}
                >
                  <i style={{ height: 2 + 2 * i }} />
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
      <section>
        <h3>보기</h3>
        {!catalogOnly && (
          <label className="option">
            펜 위치
            <Switch
              checked={s.pen}
              onCheckedChange={(pen) => update({ pen })}
            />
          </label>
        )}
        <label className="option">
          기준선
          <Switch
            checked={s.guides}
            onCheckedChange={(guides) => update({ guides })}
          />
        </label>
        {letter.paths.length > 0 && (
          <label className="option">
            배경 글자
            <Switch
              checked={s.ghost}
              onCheckedChange={(ghost) => update({ ghost })}
            />
          </label>
        )}
        <label className="option">
          점 격자
          <Switch
            checked={s.dots}
            onCheckedChange={(dots) => update({ dots })}
          />
        </label>
      </section>
    </aside>
  );
}
