import { useState } from "react";
import { Check, LayoutGrid } from "lucide-react";
import type { Script } from "./engine/model";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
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
        <span>{script.label}</span>
        <LayoutGrid size={16} />
      </DialogTrigger>
      <DialogContent className="script-dialog">
        <DialogTitle>문자 체계</DialogTitle>
        <DialogDescription className="sr-only">
          사용할 문자를 선택하세요.
        </DialogDescription>
        <div className="script-grid">
          {scripts.map((s) => (
            <button
              key={s.id}
              aria-pressed={s.id === script.id}
              onClick={() => {
                setOpen(false);
                if (s.id !== script.id) change(s);
              }}
            >
              <span
                lang={s.lang}
                style={{
                  fontFamily: "Glyphian" + s.fontId.replace(/[^a-z0-9]/gi, ""),
                }}
              >
                {s.letters[0]?.char}
              </span>
              {s.label}
              {s.id === script.id && <Check size={16} />}
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
