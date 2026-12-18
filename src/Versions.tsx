import { useState, useEffect, useRef } from "react";
import {
  BookOpen,
  PenLine,
  ChevronDown,
  Trash2,
  Download,
  FileUp,
  FileDown,
  Check,
} from "lucide-react";
import type { Take } from "./engine/ink";
import { Preview } from "./Stage";
import { HoldDangerButton } from "./HoldDangerButton";
import type { Letter } from "./engine/model";

function useMenu() {
  const [open, toggle] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) toggle(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") toggle(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return { open, toggle, ref };
}
type Props = {
  base: Letter;
  items: Take[];
  active?: Take;
  choose: (take?: Take) => void;
  write: () => void;
  remove: (item: Take) => void;
};
export function VersionSwitch({
  base,
  items,
  active,
  choose,
  write,
  remove,
}: Props) {
  const { open, toggle, ref } = useMenu();
  const select = (take?: Take) => {
    toggle(false);
    choose(take);
  };
  return (
    <div className="version-box" ref={ref}>
      <div className="versions">
        <button
          title="기본 자형"
          aria-label="기본 자형"
          aria-pressed={!active}
          onClick={() => select()}
        >
          <BookOpen />
          <span>기본</span>
        </button>
        <button
          title="내 필기"
          aria-label="내 필기"
          aria-pressed={!!active}
          onClick={() => {
            if (!items.length) write();
            else if (active) toggle(!open);
            else select(items[0]);
          }}
        >
          <PenLine />
          <span>내 필기</span>
        </button>
        {items.length > 0 && (
          <button
            className="takes-more"
            aria-label="저장한 버전"
            aria-expanded={open}
            onClick={() => toggle(!open)}
          >
            <ChevronDown />
          </button>
        )}
      </div>
      {open && (
        <div className="small-menu versions-menu">
          <button
            className="new-take"
            onClick={() => {
              toggle(false);
              write();
            }}
          >
            <PenLine />새 필기
          </button>
          <div className="take-list">
            {items.map((item) => (
              <div className="take" key={item.id}>
                <button
                  aria-pressed={item.id === active?.id}
                  onClick={() => select(item)}
                >
                  <Preview
                    selection={null}
                    letter={{
                      ...base,
                      paths: item.paths,
                      doc: item.document,
                      previewBox: item.document?.route
                        ? base.previewBox
                        : "-12 -12 524 424",
                    }}
                  />
                  <span>
                    {item.document?.revision
                      ? item.document.revision.verified
                        ? "검토 완료"
                        : "편집본"
                      : item.samples
                        ? "내 필기"
                        : "가져온 자형"}
                    <small>
                      {new Date(item.created).toLocaleString("ko-KR", {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })}
                    </small>
                  </span>
                  {item.id === active?.id && <Check />}
                </button>
                <HoldDangerButton
                  className="hold-pill version-delete"
                  aria-label="버전 삭제"
                  title="1.5초 눌러 삭제"
                  onConfirm={() => remove(item)}
                >
                  <Trash2 />
                  삭제
                </HoldDangerButton>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
export function Files({
  download,
  animated,
  svg,
  upload,
}: {
  download: (html?: boolean) => void;
  animated: boolean;
  svg?: () => void;
  upload: (f: File) => void;
}) {
  const { open, toggle, ref } = useMenu();
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="files" ref={ref}>
      <button
        className="icon"
        aria-label="내보내기"
        title="파일"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <Download />
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept=".json,application/json"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) upload(f);
          e.target.value = "";
        }}
      />
      {open && (
        <div className="small-menu file-menu">
          {svg && (
            <button
              onClick={() => {
                toggle(false);
                svg();
              }}
            >
              <FileDown />
              SVG 내보내기
            </button>
          )}
          {animated && (
            <>
              <button
                onClick={() => {
                  toggle(false);
                  download(true);
                }}
              >
                <FileDown />
                HTML 재생 파일
              </button>
              <button
                onClick={() => {
                  toggle(false);
                  download();
                }}
              >
                <FileDown />
                JSON 내보내기
              </button>
            </>
          )}
          <button
            onClick={() => {
              toggle(false);
              input.current?.click();
            }}
          >
            <FileUp />
            JSON 불러오기
          </button>
        </div>
      )}
    </div>
  );
}
