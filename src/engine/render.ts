import type { GlyphDocument, StyleSpec } from "./model";
import type { Selection } from "./selection";
import { jerk } from "./score";
import { phase, windowFor } from "./motion";
import { unpack } from "./shape";
function build(doc: GlyphDocument) {
  const layer = document.createElement("canvas");
  layer.width = 500;
  layer.height = 400;
  const ctx = layer.getContext("2d")!,
    data = ctx.createImageData(500, 400),
    pixels = new Uint32Array(data.data.buffer);
  const source = unpack(doc.regions),
    map = source.slice();
  // Extend colors under antialiased edges before clipping to the vector outline.
  for (let i = 0; i < source.length; i++)
    if (source[i])
      for (const j of [-501, -500, -499, -1, 1, 499, 500, 501])
        if (!map[i + j]) map[i + j] = source[i];
  const ids: number[] = [],
    positions = new Float64Array(map.length);
  const total = doc.lengths.reduce((a, b) => a + b, 0),
    starts = doc.lengths.map((_, i) =>
      doc.lengths.slice(0, i).reduce((a, b) => a + b, 0),
    );
  map.forEach((v, i) => {
    if (v) {
      const s = (v >>> 16) - 1;
      ids.push(i);
      positions[i] =
        (starts[s] + ((v & 65535) / 65535) * doc.lengths[s]) / total;
    }
  });
  return {
    ctx,
    layer,
    data,
    pixels,
    map,
    positions,
    ids,
    outline: new Path2D(doc.font.d),
    paths: doc.paths.map((d) => new Path2D(d)),
  };
}
const strokes = new WeakMap<GlyphDocument, Path2D[]>();
const cache = new WeakMap<GlyphDocument, ReturnType<typeof build>>();
export function paint(
  canvas: HTMLCanvasElement,
  doc: GlyphDocument,
  at: number,
  selection: Selection = null,
  hidden: number[] = [],
  ghost = false,
  style: StyleSpec = doc.style,
  thumb = false,
  options: {
    penMs?: number;
    guides?: boolean;
    numbers?: boolean;
    zoom?: number;
  } = {},
) {
  const center = style.mode === "center" || !doc.regions.runs.length;
  const c = canvas.getContext("2d")!,
    { start, end } = windowFor(doc.lengths, selection);
  let paths = strokes.get(doc);
  if (!paths) {
    paths = doc.paths.map((d) => new Path2D(d));
    strokes.set(doc, paths);
  }
  const getLayer = () => {
    let state = cache.get(doc);
    if (!state) {
      state = build(doc);
      cache.set(doc, state);
    }
    return state;
  };
  c.save();
  c.clearRect(0, 0, canvas.width, canvas.height);
  c.scale(canvas.width / 500, canvas.height / 400);
  const before = thumb ? "#d6d8e1" : "#a5a6b7",
    guide = thumb ? "#d6d8e1" : "#e6e7ee";
  const zoom = options.zoom ?? 1;
  c.translate(250, 200);
  c.scale(zoom, zoom);
  c.translate(-250, -200);
  if (options.guides) {
    c.fillStyle = "#d8dae7";
    for (const y of doc.metrics.guides) c.fillRect(0, y, 500, 0.75);
  }
  c.save();
  if (center) {
    c.lineCap = c.lineJoin = "round";
    c.lineWidth = style.width;
    const draw = (p: Path2D, len: number, a: number, b: number, color: string) => {
      if (b <= a) return;
      c.strokeStyle = color;
      c.setLineDash([(b - a) * len, 1e6]);
      c.lineDashOffset = -a * len;
      c.stroke(p);
    };
    if (ghost) {
      paths.forEach((p, i) => {
        if (!hidden.includes(i)) draw(p, doc.lengths[i], 0, 1, guide);
      });
    }
    paths.forEach((p, i) => {
      if (hidden.includes(i)) return;
      const from = phase(start, i, doc.lengths);
      draw(p, doc.lengths[i], 0, from, before);
    });
    paths.forEach((p, i) => {
      if (hidden.includes(i)) return;
      const from = phase(start, i, doc.lengths);
      draw(
        p,
        doc.lengths[i],
        from,
        phase(Math.min(end, at), i, doc.lengths),
        style.ink,
      );
    });
  } else if (at >= 1 && !selection && !hidden.length) {
    c.fillStyle = style.ink;
    c.fill(getLayer().outline);
  } else {
    const { ctx, layer, data, pixels, map, positions, ids, outline } =
      getLayer();
    const rgba = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      return (255 << 24) | ((n & 255) << 16) | (n & 65280) | (n >> 16);
    };
    const ink = rgba(style.ink),
      past = rgba(before),
      future = ghost ? rgba(guide) : 0;
    for (const i of ids) {
      const t = positions[i];
      pixels[i] = hidden.includes((map[i] >>> 16) - 1)
        ? 0
        : t < start
          ? past
          : at > start && t <= Math.min(at, end)
            ? ink
            : future;
    }
    ctx.putImageData(data, 0, 0);
    c.clip(outline);
    c.drawImage(layer, 0, 0);
  }
  c.restore();
  if (options.penMs !== undefined || options.numbers) {
    let geometry = geoCache.get(doc);
    if (!geometry) {
      geometry = doc.paths.map((d) => {
        const p = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "path",
        );
        p.setAttribute("d", d);
        return p;
      });
      geoCache.set(doc, geometry);
    }
    if (options.numbers) {
      c.textAlign = "center";
      c.font = "bold 12px sans-serif";
      geometry.forEach((p, i) => {
        const { x, y } = p.getPointAtLength(0);
        c.fillStyle = "#5743cd";
        c.beginPath();
        c.arc(x, y - 19, 10, 0, 2 * Math.PI);
        c.fill();
        c.fillStyle = "white";
        c.fillText(String(i + 1), x, y - 15);
      });
    }
    const ms = options.penMs;
    if (ms !== undefined && at < end) {
      const flight = doc.score.flights?.find(
        (f) => ms >= f.start && ms < f.end,
      );
      let x, y;
      if (flight) {
        const t = (ms - flight.start) / (flight.end - flight.start),
          v = jerk(t);
        x = flight.from[0] + v * (flight.to[0] - flight.from[0]);
        y =
          flight.from[1] +
          v * (flight.to[1] - flight.from[1]) -
          14 * Math.sin(t * Math.PI);
      } else {
        const i = Math.max(
          0,
          geometry.findIndex((_, i) => phase(at, i, doc.lengths) < 1),
        );
        const p = geometry[i];
        ({ x, y } = p.getPointAtLength(
          phase(at, i, doc.lengths) * p.getTotalLength(),
        ));
      }
      c.fillStyle = flight ? "#998dde" : "#6952eb";
      c.strokeStyle = "white";
      c.lineWidth = 1.7;
      c.beginPath();
      c.arc(x, y, flight ? 4 : 5, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
  }
  c.restore();
}
const geoCache = new WeakMap<GlyphDocument, SVGPathElement[]>();
