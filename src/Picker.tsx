import { useState } from "react";
import { Check, LayoutGrid } from "lucide-react";
import type { Script } from "./engine/model";
import lk from "flag-icons/flags/4x3/lk.svg?url";
import india from "flag-icons/flags/4x3/in.svg?url";
import kr from "flag-icons/flags/4x3/kr.svg?url";
import sinhalaKi from "./assets/sinhala-ki.svg?url";
import devanagariKi from "./assets/devanagari-ki.svg?url";
import hangulHan from "./assets/hangul-han.svg?url";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

const samples: Record<
  string,
  {
    flag: string;
    country: string;
    native: string;
    glyph: string;
    image: string;
  }
> = {
  Sinhala: {
    flag: lk,
    country: "스리랑카",
    native: "සිංහල",
    glyph: "කි",
    image: sinhalaKi,
  },
  Devanagari: {
    flag: india,
    country: "인도",
    native: "देवनागरी",
    glyph: "कि",
    image: devanagariKi,
  },
  Hangul: {
    flag: kr,
    country: "대한민국",
    native: "한글 자모",
    glyph: "한",
    image: hangulHan,
  },
};

export function Picker({
  script,
  scripts,
  change,
}: {
  script: Script;
  scripts: Script[];
  change: (s: Script) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = samples[script.id];
  return (
    <Dialog
      open={open}
      onOpenChange={(next, details) => {
        if (details.reason !== "outside-press") setOpen(next);
      }}
    >
      <DialogTrigger
        className="script-trigger"
        aria-label={"문자 체계 선택 · " + script.label}
      >
        {current && <img className="script-flag" src={current.flag} alt="" />}
        <span>{script.label}</span>
        <LayoutGrid size={16} />
      </DialogTrigger>
      <DialogContent className="script-dialog">
        <DialogTitle>문자 체계</DialogTitle>
        <DialogDescription className="sr-only">
          사용할 문자를 선택하세요.
        </DialogDescription>
        <div className="script-grid">
          {scripts.map((s) => {
            const sample = samples[s.id];
            const active = s.id === script.id;
            const face = {
              fontFamily: "Glyphian" + s.fontId.replace(/[^a-z0-9]/gi, ""),
            };
            return (
              <button
                key={s.id}
                aria-label={s.label}
                aria-pressed={active}
                onClick={() => {
                  setOpen(false);
                  if (!active) change(s);
                }}
              >
                <span className="script-country">
                  {sample && (
                    <>
                      <img className="script-flag" src={sample.flag} alt="" />
                      {sample.country}
                    </>
                  )}
                  {active && (
                    <span className="script-check">
                      <Check size={13} strokeWidth={3} />
                    </span>
                  )}
                </span>
                {sample ? (
                  <span
                    lang={s.lang}
                    className="script-specimen"
                    role="img"
                    aria-label={sample.glyph}
                    style={{
                      maskImage: `url("${sample.image}")`,
                      WebkitMaskImage: `url("${sample.image}")`,
                    }}
                  />
                ) : (
                  <span
                    className="script-specimen fallback"
                    lang={s.lang}
                    style={face}
                  >
                    {s.letters[0]?.char}
                  </span>
                )}
                <strong>{s.label}</strong>
                {sample && (
                  <span className="script-native" lang={s.lang} style={face}>
                    {sample.native}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
