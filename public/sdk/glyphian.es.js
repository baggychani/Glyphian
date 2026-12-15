// src/engine/motion.ts
function e(e, t, n) {
	let r = n.reduce((e, t) => e + t, 0) * e, i = n.slice(0, t).reduce((e, t) => e + t, 0);
	return Math.min(1, Math.max(0, (r - i) / n[t]));
}
function t(e, t, n) {
	let r = e.reduce((e, t) => e + t, 0);
	return (e.slice(0, t).reduce((e, t) => e + t, 0) + e[t] * n) / r;
}
function n(e, n) {
	return n ? {
		start: t(e, n.stroke, n.from),
		end: t(e, n.lastStroke ?? n.stroke, n.to)
	} : {
		start: 0,
		end: 1
	};
}
// src/engine/score.ts
var r = (e) => e ** 3 * (10 - 15 * e + 6 * e * e);
function i(e, t) {
	let { start: r, end: i } = n(e.lengths, t), a = e.score.ticks;
	function o(e, t, n = !0) {
		let r = t === "ms" ? "at" : "ms", i = -1, o = a.length;
		for (; o - i > 1;) {
			let r = i + o >> 1;
			(n ? a[r][t] <= e : a[r][t] < e) ? i = r : o = r;
		}
		if (i < 0) return a[0][r];
		if (o >= a.length) return a.at(-1)[r];
		let s = a[i], c = a[o];
		return s[r] + (c[r] - s[r]) * (e - s[t]) / (c[t] - s[t]);
	}
	let s = r === 0 ? 0 : o(r, "at"), c = (i === 1 ? a.at(-1).ms : o(i, "at", !1)) - s;
	return {
		start: r,
		end: i,
		duration: c,
		offset: s,
		at: (e) => e >= c ? i : e <= 0 ? r : o(e + s, "ms"),
		seek: (e) => e <= r ? 0 : e >= i ? c : o(e, "at") - s
	};
}
var a = 2e5;
function o(e) {
	let t = new Uint32Array(a);
	for (let [n, r, i] of e.runs) t.fill(i, n, n + r);
	return t;
}
// src/engine/render.ts
function s(e) {
	let t = document.createElement("canvas");
	t.width = 500, t.height = 400;
	let n = t.getContext("2d"), r = n.createImageData(500, 400), i = new Uint32Array(r.data.buffer), a = o(e.regions), s = a.slice();
	for (let e = 0; e < a.length; e++) if (a[e]) for (let t of [
		-501,
		-500,
		-499,
		-1,
		1,
		499,
		500,
		501
	]) s[e + t] || (s[e + t] = a[e]);
	let c = [], l = new Float64Array(s.length), u = e.lengths.reduce((e, t) => e + t, 0), d = e.lengths.map((t, n) => e.lengths.slice(0, n).reduce((e, t) => e + t, 0));
	return s.forEach((t, n) => {
		if (t) {
			let r = (t >>> 16) - 1;
			c.push(n), l[n] = (d[r] + (t & 65535) / 65535 * e.lengths[r]) / u;
		}
	}), {
		ctx: n,
		layer: t,
		data: r,
		pixels: i,
		map: s,
		positions: l,
		ids: c,
		outline: new Path2D(e.font.d),
		paths: e.paths.map((e) => new Path2D(e))
	};
}
var c = /* @__PURE__ */ new WeakMap(), l = /* @__PURE__ */ new WeakMap();
function u(t, i, a, o = null, u = [], f = !1, p = i.style, m = !1, h = {}) {
	let g = p.mode === "center" || !i.regions.runs.length, _ = t.getContext("2d"), { start: v, end: y } = n(i.lengths, o), b = c.get(i);
	b || (b = i.paths.map((e) => new Path2D(e)), c.set(i, b));
	let x = () => {
		let e = l.get(i);
		return e || (e = s(i), l.set(i, e)), e;
	};
	_.save(), _.clearRect(0, 0, t.width, t.height), _.scale(t.width / 500, t.height / 400);
	let S = m ? "#d6d8e1" : "#a5a6b7", C = m ? "#d6d8e1" : "#e6e7ee", w = h.zoom ?? 1;
	if (_.translate(250, 200), _.scale(w, w), _.translate(-250, -200), h.guides) {
		_.fillStyle = "#d8dae7";
		for (let e of i.metrics.guides) _.fillRect(0, e, 500, .75);
	}
	if (_.save(), g) {
		_.lineCap = _.lineJoin = "round", _.lineWidth = p.width;
		let t = (e, t, n, r, i) => {
			r <= n || (_.strokeStyle = i, _.setLineDash([(r - n) * t, 1e6]), _.lineDashOffset = -n * t, _.stroke(e));
		};
		f && b.forEach((e, n) => {
			u.includes(n) || t(e, i.lengths[n], 0, 1, C);
		}), b.forEach((n, r) => {
			if (u.includes(r)) return;
			let a = e(v, r, i.lengths);
			t(n, i.lengths[r], 0, a, S);
		}), b.forEach((n, r) => {
			if (u.includes(r)) return;
			let o = e(v, r, i.lengths);
			t(n, i.lengths[r], o, e(Math.min(y, a), r, i.lengths), p.ink);
		});
	} else if (a >= 1 && !o && !u.length) _.fillStyle = p.ink, _.fill(x().outline);
	else {
		let { ctx: e, layer: t, data: n, pixels: r, map: i, positions: o, ids: s, outline: c } = x(), l = (e) => {
			let t = parseInt(e.slice(1), 16);
			return 255 << 24 | (t & 255) << 16 | t & 65280 | t >> 16;
		}, d = l(p.ink), m = l(S), h = f ? l(C) : 0;
		for (let e of s) {
			let t = o[e];
			r[e] = u.includes((i[e] >>> 16) - 1) ? 0 : t < v ? m : a > v && t <= Math.min(a, y) ? d : h;
		}
		e.putImageData(n, 0, 0), _.clip(c), _.drawImage(t, 0, 0);
	}
	if (_.restore(), h.penMs !== void 0 || h.numbers) {
		let t = d.get(i);
		t || (t = i.paths.map((e) => {
			let t = document.createElementNS("http://www.w3.org/2000/svg", "path");
			return t.setAttribute("d", e), t;
		}), d.set(i, t)), h.numbers && (_.textAlign = "center", _.font = "bold 12px sans-serif", t.forEach((e, t) => {
			let { x: n, y: r } = e.getPointAtLength(0);
			_.fillStyle = "#5743cd", _.beginPath(), _.arc(n, r - 19, 10, 0, 2 * Math.PI), _.fill(), _.fillStyle = "white", _.fillText(String(t + 1), n, r - 15);
		}));
		let n = h.penMs;
		if (n !== void 0 && a < y) {
			let o = i.score.flights?.find((e) => n >= e.start && n < e.end), s, c;
			if (o) {
				let e = (n - o.start) / (o.end - o.start), t = r(e);
				s = o.from[0] + t * (o.to[0] - o.from[0]), c = o.from[1] + t * (o.to[1] - o.from[1]) - 14 * Math.sin(e * Math.PI);
			} else {
				let n = Math.max(0, t.findIndex((t, n) => e(a, n, i.lengths) < 1)), r = t[n];
				({x: s, y: c} = r.getPointAtLength(e(a, n, i.lengths) * r.getTotalLength()));
			}
			_.fillStyle = o ? "#998dde" : "#6952eb", _.strokeStyle = "white", _.lineWidth = 1.7, _.beginPath(), _.arc(s, c, o ? 4 : 5, 0, Math.PI * 2), _.fill(), _.stroke();
		}
	}
	_.restore();
}
var d = /* @__PURE__ */ new WeakMap();
// src/engine/selection.ts
function f(e) {
	return e.flatMap((e, t) => e.map((n, r) => ({
		stroke: t,
		from: e[r - 1] ?? 0,
		to: n,
		step: r + 1
	})));
}
function p(e, t) {
	let n = [];
	for (let r of f(e)) {
		let e = n.at(-1);
		e && r.from === 0 && t.includes(r.stroke - 1) ? (e.lastStroke = r.stroke, e.to = r.to) : n.push(r);
	}
	return n;
}
function m(e) {
	return {
		stroke: e,
		from: 0,
		to: 1,
		step: 0
	};
}
// src/sdk.ts
var h = class {
	canvas = document.createElement("canvas");
	data;
	position = 1;
	selection = null;
	timing;
	frame = 0;
	hold = 0;
	elapsed = 0;
	speed;
	loop;
	ghost;
	options;
	constructor(e, t, n = {}) {
		let r = e instanceof HTMLElement ? {
			...n,
			target: e,
			data: t
		} : e, a = typeof r.target == "string" ? document.querySelector(r.target) : r.target;
		if (!a) throw Error("Missing Glyphian target");
		let o = r.data, s = r;
		if (this.options = s, o.format !== "glyphian-v2") throw Error("Glyphian v2 required");
		this.data = o, this.speed = s.speed ?? o.style.speed, this.loop = s.loop ?? !1, this.ghost = s.ghost ?? !1, this.timing = i(o, null);
		let c = this.canvas;
		c.width = 1500, c.height = 1200, c.style.cssText = "display:block;width:100%;height:100%;object-fit:contain", c.setAttribute("aria-label", o.character), a.append(c), this.draw();
	}
	get progress() {
		return this.position;
	}
	get playing() {
		return !!(this.frame || this.hold);
	}
	get steps() {
		return p(this.data.phaseEnds, this.data.joinAfter);
	}
	draw() {
		u(this.canvas, this.data, this.position, this.selection, [], this.ghost, this.data.style, !1, {
			penMs: this.options.showPen ? this.elapsed + this.timing.offset : void 0,
			guides: this.options.showGuidelines,
			numbers: this.options.showNumbers,
			zoom: this.options.zoom
		});
	}
	setZoom(e) {
		this.options = {
			...this.options,
			zoom: e
		}, this.draw();
	}
	stop() {
		this.seek(this.timing.start);
	}
	select(e) {
		this.pause(), this.selection = e, this.timing = i(this.data, e), this.seek(this.timing.start);
	}
	selectStep(e) {
		if (e < 0 || e > this.steps.length || !Number.isInteger(e)) throw RangeError();
		this.select(e ? this.steps[e - 1] : null);
	}
	selectStroke(e) {
		if (!this.data.paths[e - 1]) throw RangeError();
		this.select(m(e - 1));
	}
	seek(e) {
		this.pause(), this.position = Math.min(this.timing.end, Math.max(this.timing.start, e)), this.elapsed = this.timing.seek(this.position), this.draw();
	}
	pause() {
		cancelAnimationFrame(this.frame), clearTimeout(this.hold), this.frame = this.hold = 0;
	}
	replay() {
		this.seek(this.timing.start), this.play();
	}
	play() {
		if (this.playing) return;
		this.position >= this.timing.end && this.seek(this.timing.start);
		let e = performance.now(), t = (n) => {
			this.elapsed += Math.max(0, n - e) * this.speed, e = n, this.position = this.timing.at(this.elapsed), this.draw(), this.position < this.timing.end ? this.frame = requestAnimationFrame(t) : (this.frame = 0, this.loop && (this.hold = window.setTimeout(() => {
				this.hold = 0, this.loop && this.replay();
			}, 700)), this.canvas.dispatchEvent(new Event("ended")));
		};
		this.frame = requestAnimationFrame(t);
	}
	destroy() {
		this.pause(), this.canvas.remove();
	}
};
export { h as StrokePlayer };
