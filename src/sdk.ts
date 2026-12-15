import { paint } from "./engine/render";
import { clock } from "./engine/score";
import { teachingSteps, wholeStroke, type Selection } from "./engine/selection";
import type { GlyphDocument } from "./engine/model";
type Options = {
  loop?: boolean;
  speed?: number;
  ghost?: boolean;
  showPen?: boolean;
  showGuidelines?: boolean;
  showNumbers?: boolean;
  zoom?: number;
};
type Init = Options & { target: HTMLElement | string; data: GlyphDocument };
export class StrokePlayer {
  readonly canvas = document.createElement("canvas");
  readonly data: GlyphDocument;
  private position = 1;
  private selection: Selection = null;
  private timing: ReturnType<typeof clock>;
  private frame = 0;
  private hold = 0;
  private elapsed = 0;
  speed: number;
  loop: boolean;
  ghost: boolean;
  private options: Options;
  constructor(config: Init);
  constructor(target: HTMLElement, data: GlyphDocument, options?: Options);
  constructor(
    input: HTMLElement | Init,
    payload?: GlyphDocument,
    opts: Options = {},
  ) {
    const config =
      input instanceof HTMLElement
        ? { ...opts, target: input, data: payload! }
        : input;
    const target =
      typeof config.target === "string"
        ? document.querySelector(config.target)
        : config.target;
    if (!target) throw Error("Missing Glyphian target");
    const data = config.data,
      options = config;
    this.options = options;
    if (data.format !== "glyphian-v2") throw Error("Glyphian v2 required");
    this.data = data;
    this.speed = options.speed ?? data.style.speed;
    this.loop = options.loop ?? false;
    this.ghost = options.ghost ?? false;
    this.timing = clock(data, null);
    const c = this.canvas;
    c.width = 1500;
    c.height = 1200;
    c.style.cssText = "display:block;width:100%;height:100%;object-fit:contain";
    c.setAttribute("aria-label", data.character);
    target.append(c);
    this.draw();
  }
  get progress() {
    return this.position;
  }
  get playing() {
    return !!(this.frame || this.hold);
  }
  get steps() {
    return teachingSteps(this.data.phaseEnds, this.data.joinAfter);
  }
  private draw() {
    paint(
      this.canvas,
      this.data,
      this.position,
      this.selection,
      [],
      this.ghost,
      this.data.style,
      false,
      {
        penMs: this.options.showPen
          ? this.elapsed + this.timing.offset
          : undefined,
        guides: this.options.showGuidelines,
        numbers: this.options.showNumbers,
        zoom: this.options.zoom,
      },
    );
  }
  setZoom(zoom: number) {
    this.options = { ...this.options, zoom };
    this.draw();
  }
  stop() {
    this.seek(this.timing.start);
  }
  private select(part: Selection) {
    this.pause();
    this.selection = part;
    this.timing = clock(this.data, part);
    this.seek(this.timing.start);
  }
  selectStep(index: number) {
    if (index < 0 || index > this.steps.length || !Number.isInteger(index))
      throw RangeError();
    this.select(index ? this.steps[index - 1] : null);
  }
  selectStroke(index: number) {
    if (!this.data.paths[index - 1]) throw RangeError();
    this.select(wholeStroke(index - 1));
  }
  seek(progress: number) {
    this.pause();
    this.position = Math.min(
      this.timing.end,
      Math.max(this.timing.start, progress),
    );
    this.elapsed = this.timing.seek(this.position);
    this.draw();
  }
  pause() {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.hold);
    this.frame = this.hold = 0;
  }
  replay() {
    this.seek(this.timing.start);
    this.play();
  }
  play() {
    if (this.playing) return;
    if (this.position >= this.timing.end) this.seek(this.timing.start);
    let last = performance.now();
    const tick = (now: number) => {
      this.elapsed += Math.max(0, now - last) * this.speed;
      last = now;
      this.position = this.timing.at(this.elapsed);
      this.draw();
      if (this.position < this.timing.end)
        this.frame = requestAnimationFrame(tick);
      else {
        this.frame = 0;
        if (this.loop)
          this.hold = window.setTimeout(() => {
            this.hold = 0;
            if (this.loop) this.replay();
          }, 700);
        this.canvas.dispatchEvent(new Event("ended"));
      }
    };
    this.frame = requestAnimationFrame(tick);
  }
  destroy() {
    this.pause();
    this.canvas.remove();
  }
}
