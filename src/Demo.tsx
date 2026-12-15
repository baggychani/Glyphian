import { useEffect, useRef } from "react";
import { StrokePlayer } from "./sdk";
import type { GlyphDocument } from "./engine/model";
export function Demo({
  doc,
  guides = false,
  showPen = true,
}: {
  doc: GlyphDocument;
  guides?: boolean;
  showPen?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const p = new StrokePlayer(ref.current!, doc, {
      loop: true,
      ghost: true,
      showPen,
      showGuidelines: guides,
    });
    p.play();
    return () => p.destroy();
  }, [doc, guides, showPen]);
  return <div ref={ref} className="demo" />;
}
import { rebuild, trackFrom } from "./engine/document";
import { clock } from "./engine/score";
import { paint } from "./engine/render";
export function Comparison({ doc }: { doc: GlyphDocument }) {
  const parent = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const views = [true, false].map((recorded, i) => {
      const d = rebuild(doc, {
        ...trackFrom(doc),
        recorded,
        lifts: [],
        tempos: [],
      });
      return {
        d,
        timer: clock(d, null),
        canvas: parent.current!.querySelectorAll("canvas")[i],
      };
    });
    const duration = Math.max(...views.map((v) => v.timer.duration));
    let epoch = performance.now(),
      frame = 0;
    function tick(now: number) {
      const ms = (now - epoch) * doc.style.speed;
      for (const { d, timer, canvas } of views)
        paint(canvas, d, timer.at(ms), null, [], true, d.style, false, {
          penMs: ms,
        });
      if (ms >= duration + 700 * doc.style.speed) epoch = now;
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [doc]);
  return (
    <div className="comparison" ref={parent}>
      {["필기 기록", "생성 리듬"].map((name) => (
        <figure key={name}>
          <canvas width={1000} height={800} />
          <figcaption>{name}</figcaption>
        </figure>
      ))}
    </div>
  );
}
