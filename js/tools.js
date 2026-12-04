'use strict';
/* Tools. Each tool may implement:
 *   down(p, e, app) / move(p, e, app) / up(p, e, app)   -- p = {x, y, sx, sy, pressure} (doc + screen coords)
 *   hover(p, e, app), overlay(ctx, app), key(e, app) -> handled?, cancel(app), activate(app), deactivate(app)
 * Option values live in App.opts[toolId]. */

const Tools = {};

const SEL_MODE_OPT = {
  id: 'mode', type: 'segmented', value: 'replace', title: 'Selection mode (or hold Shift = add, Alt = subtract)',
  options: [['replace', 'New'], ['add', 'Add'], ['subtract', 'Subtract'], ['intersect', 'Intersect']],
};

const BRUSH_OPTS = [
  { id: 'size', label: 'Size', type: 'range', min: 1, max: 500, value: 20, unit: 'px' },
  { id: 'hardness', label: 'Hardness', type: 'range', min: 0, max: 100, value: 80, unit: '%' },
  { id: 'opacity', label: 'Opacity', type: 'range', min: 1, max: 100, value: 100, unit: '%' },
];

function selMode(e, opts) {
  if (e.shiftKey && e.altKey) return 'intersect';
  if (e.shiftKey) return 'add';
  if (e.altKey) return 'subtract';
  return opts.mode || 'replace';
}

function requireLayer(app, paint = false) {
  const l = app.doc?.activeLayer;
  if (!l) return null;
  if (paint && !l.visible) {
    UI.toast('The active layer is hidden — show it before painting.');
    return null;
  }
  return l;
}

function normRect(a, b) {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

/** Constrain b relative to a: square box, or 45° angles for lines. */
function constrain(a, b, angles = false) {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (angles) {
    const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    const len = Math.hypot(dx, dy);
    return { x: a.x + Math.cos(ang) * len, y: a.y + Math.sin(ang) * len };
  }
  const m = Math.max(Math.abs(dx), Math.abs(dy));
  return { x: a.x + Math.sign(dx || 1) * m, y: a.y + Math.sign(dy || 1) * m };
}

/** Dashed black/white outline for in-progress selections, drawn in screen space. */
function strokeAnts(ctx, buildPath) {
  ctx.save();
  ctx.beginPath();
  buildPath(ctx);
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#000';
  ctx.stroke();
  ctx.strokeStyle = '#fff';
  ctx.setLineDash([4, 4]);
  ctx.stroke();
  ctx.restore();
}

function pickLayer(doc, p) {
  for (let i = doc.layers.length - 1; i >= 0; i--) {
    const l = doc.layers[i];
    if (l.visible && l.alphaAt(p.x, p.y) > 10) return l;
  }
  return null;
}

/* ================= Move ================= */

Tools.move = {
  id: 'move', name: 'Move', hotkey: 'V', icon: 'move', cursor: 'move',
  hint: 'Drag to move the layer — or the selected pixels if there is a selection. Arrow keys nudge. Ctrl+drag auto-selects.',
  options: [
    { id: 'autoSelect', label: 'Auto-select layer', type: 'check', value: false },
    { type: 'sep' },
    { type: 'button', label: 'Free Transform', action: () => App.run('freeTransform') },
  ],
  down(p, e, app) {
    const d = app.doc;
    let l = d.activeLayer;
    if (app.opts.move.autoSelect || e.ctrlKey || e.metaKey) {
      const hit = pickLayer(d, p);
      if (hit && hit !== l) { d.activeIndex = d.layers.indexOf(hit); l = hit; app.updateUI(); }
    }
    if (!l) return;
    const s = (this.s = { start: p, layer: l, ox: l.x, oy: l.y, dx: 0, dy: 0, float: null });
    if (d.selection) {
      // Lift the selected pixels into a floating canvas.
      const fl = d.layerDocCanvas(l);
      const fc = fl.getContext('2d');
      fc.globalCompositeOperation = 'destination-in';
      fc.drawImage(d.selection, 0, 0);
      const base = cloneCanvas(l.canvas);
      const bc = base.getContext('2d');
      bc.globalCompositeOperation = 'destination-out';
      bc.drawImage(d.selection, -l.x, -l.y);
      s.float = fl;
      s.base = base;
      l._render = (c) => { c.drawImage(base, l.x, l.y); c.drawImage(fl, s.dx, s.dy); };
      d.invalidate();
    }
  },
  move(p, e, app) {
    const s = this.s;
    if (!s) return;
    let dx = Math.round(p.x - s.start.x), dy = Math.round(p.y - s.start.y);
    if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
    s.dx = dx;
    s.dy = dy;
    if (s.float) app.selOffset = { x: dx, y: dy };
    else { s.layer.x = s.ox + dx; s.layer.y = s.oy + dy; }
    app.setInfo(`Δx: ${dx}  Δy: ${dy}`);
    app.doc.invalidate();
  },
  up(p, e, app) {
    const s = this.s;
    this.s = null;
    if (!s) return;
    const d = app.doc, l = s.layer;
    if (s.float) {
      l._render = null;
      app.selOffset = null;
      if (s.dx || s.dy) {
        if (l.type === 'text') l.rasterize();
        l.canvas = s.base;
        const ctx = l.coverRect(s.dx, s.dy, s.dx + d.width, s.dy + d.height);
        ctx.drawImage(s.float, s.dx - l.x, s.dy - l.y);
        d.setSelection(Sel.translate(d.selection, s.dx, s.dy, d.width, d.height));
        d.commit('Move Selection');
      } else d.invalidate();
    } else if (s.dx || s.dy) d.commit('Move');
  },
  cancel(app) {
    const s = this.s;
    this.s = null;
    if (!s) return;
    s.layer._render = null;
    s.layer.x = s.ox;
    s.layer.y = s.oy;
    app.selOffset = null;
    app.doc?.invalidate();
  },
  key(e, app) {
    const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const dir = dirs[e.key];
    const l = app.doc?.activeLayer;
    if (!dir || !l || e.ctrlKey || e.metaKey || e.altKey) return false;
    if (this.s) return true; // mid-drag: ignore rather than commit a half-dragged state
    const d = app.doc;
    const step = e.shiftKey ? 10 : 1;
    const dx = dir[0] * step, dy = dir[1] * step;
    if (d.selection) {
      // Like dragging: move only the selected pixels, and the selection with them.
      if (!l.visible) return true;
      const fl = d.layerDocCanvas(l);
      const fc = fl.getContext('2d');
      fc.globalCompositeOperation = 'destination-in';
      fc.drawImage(d.selection, 0, 0);
      if (l.type === 'text') l.rasterize();
      const bc = l.mutable();
      bc.globalCompositeOperation = 'destination-out';
      bc.drawImage(d.selection, -l.x, -l.y);
      const ctx = l.coverRect(dx, dy, dx + d.width, dy + d.height);
      ctx.drawImage(fl, dx - l.x, dy - l.y);
      d.setSelection(Sel.translate(d.selection, dx, dy, d.width, d.height));
    } else {
      l.x += dx;
      l.y += dy;
    }
    // Coalesce consecutive nudges of one layer so holding a key can't flush the undo history.
    const top = d.history[d.historyIndex];
    if (top && top.label === 'Nudge' && top.nudgeLayer === l.id && d.historyIndex === d.history.length - 1 && d.historyIndex > 0) {
      d.history.pop();
      d.historyIndex--;
    }
    d.commit('Nudge');
    d.history[d.historyIndex].nudgeLayer = l.id;
    return true;
  },
};

/* ================= Marquee (rect / ellipse) ================= */

function makeMarquee(id, name, ellipse) {
  return {
    id, name, hotkey: 'M', icon: ellipse ? 'ellipse' : 'marquee', cursor: 'crosshair',
    hint: 'Drag to select. Shift = add, Alt = subtract, Shift+Alt = intersect. Hold Shift while dragging for a square/circle. Click to deselect.',
    options: [SEL_MODE_OPT],
    down(p, e, app) {
      this.s = { a: p, b: p, mode: selMode(e, app.opts[id]), shiftAtStart: e.shiftKey };
    },
    move(p, e, app) {
      if (!this.s) return;
      this.s.b = e.shiftKey && !this.s.shiftAtStart ? constrain(this.s.a, p) : p;
      const r = this.rect();
      app.setInfo(`W: ${r.w}  H: ${r.h}`);
    },
    rect() {
      const r = normRect(this.s.a, this.s.b);
      const x = Math.round(r.x), y = Math.round(r.y);
      return { x, y, w: Math.round(r.x + r.w) - x, h: Math.round(r.y + r.h) - y };
    },
    up(p, e, app) {
      if (!this.s) return;
      const r = this.rect(), mode = this.s.mode;
      this.s = null;
      const d = app.doc;
      if (r.w < 1 || r.h < 1) {
        if (mode === 'replace' && d.selection) { d.setSelection(null); d.commit('Deselect'); }
        return;
      }
      const shape = Sel.shape(d.width, d.height, (ctx) => {
        if (ellipse) ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
        else ctx.rect(r.x, r.y, r.w, r.h);
      });
      d.setSelection(Sel.combine(d.selection, shape, mode));
      d.commit(ellipse ? 'Elliptical Select' : 'Rectangular Select');
    },
    overlay(ctx, app) {
      if (!this.s) return;
      const r = this.rect();
      const a = app.toScreen(r.x, r.y), z = app.doc.view.zoom;
      strokeAnts(ctx, (c) => {
        if (ellipse) c.ellipse(a.x + (r.w * z) / 2, a.y + (r.h * z) / 2, Math.max(0.1, (r.w * z) / 2), Math.max(0.1, (r.h * z) / 2), 0, 0, Math.PI * 2);
        else c.rect(Math.round(a.x) + 0.5, Math.round(a.y) + 0.5, Math.round(r.w * z), Math.round(r.h * z));
      });
    },
    cancel() { this.s = null; },
  };
}
Tools.marquee = makeMarquee('marquee', 'Rectangle Select', false);
Tools.ellipse = makeMarquee('ellipse', 'Ellipse Select', true);

/* ================= Lasso ================= */

Tools.lasso = {
  id: 'lasso', name: 'Lasso', hotkey: 'L', icon: 'lasso', cursor: 'crosshair',
  hint: 'Drag a freehand outline. Shift = add, Alt = subtract.',
  options: [SEL_MODE_OPT],
  down(p, e, app) { this.s = { pts: [p], mode: selMode(e, app.opts.lasso) }; },
  move(p, e, app) {
    if (!this.s) return;
    const last = this.s.pts[this.s.pts.length - 1];
    if (Math.hypot(p.x - last.x, p.y - last.y) * app.doc.view.zoom >= 2) this.s.pts.push(p);
  },
  up(p, e, app) {
    const s = this.s;
    this.s = null;
    if (!s) return;
    const d = app.doc;
    if (s.pts.length < 3) {
      if (s.mode === 'replace' && d.selection) { d.setSelection(null); d.commit('Deselect'); }
      return;
    }
    const shape = Sel.shape(d.width, d.height, (ctx) => {
      ctx.moveTo(s.pts[0].x, s.pts[0].y);
      for (const q of s.pts) ctx.lineTo(q.x, q.y);
      ctx.closePath();
    });
    d.setSelection(Sel.combine(d.selection, shape, s.mode));
    d.commit('Lasso');
  },
  overlay(ctx, app) {
    if (!this.s) return;
    strokeAnts(ctx, (c) => {
      this.s.pts.forEach((q, i) => {
        const sp = app.toScreen(q.x, q.y);
        if (i === 0) c.moveTo(sp.x, sp.y); else c.lineTo(sp.x, sp.y);
      });
    });
  },
  cancel() { this.s = null; },
};

/* ================= Magic wand ================= */

Tools.wand = {
  id: 'wand', name: 'Magic Wand', hotkey: 'W', icon: 'wand', cursor: 'crosshair',
  hint: 'Click to select similar colours. Shift = add, Alt = subtract.',
  options: [
    SEL_MODE_OPT,
    { id: 'tolerance', label: 'Tolerance', type: 'range', min: 0, max: 255, value: 32 },
    { id: 'contiguous', label: 'Contiguous', type: 'check', value: true },
    { id: 'sampleAll', label: 'Sample all layers', type: 'check', value: false },
  ],
  down(p, e, app) {
    const d = app.doc, o = app.opts.wand;
    const x = Math.floor(p.x), y = Math.floor(p.y);
    if (x < 0 || y < 0 || x >= d.width || y >= d.height || !d.activeLayer) return;
    const data = app.sampleData(o.sampleAll);
    const mask = Sel.floodMask(data.data, d.width, d.height, x, y, o.tolerance, o.contiguous);
    d.setSelection(Sel.combine(d.selection, Sel.fromMask(mask, d.width, d.height), selMode(e, o)));
    d.commit('Magic Wand');
  },
};

/* ================= Crop ================= */

Tools.crop = {
  id: 'crop', name: 'Crop', hotkey: 'C', icon: 'crop', cursor: 'crosshair',
  hint: 'Drag to set the crop area, drag inside it to move it. Enter applies, Esc cancels.',
  options: [
    { type: 'button', label: 'Apply', primary: true, action: () => Tools.crop.apply(App) },
    { type: 'button', label: 'Cancel', action: () => Tools.crop.cancel(App) },
  ],
  rect: null,
  activate() { this.rect = null; },
  deactivate() { this.rect = null; this.drag = null; },
  clampRect(r, d) {
    const x0 = clamp(Math.round(r.x), 0, d.width), y0 = clamp(Math.round(r.y), 0, d.height);
    const x1 = clamp(Math.round(r.x + r.w), 0, d.width), y1 = clamp(Math.round(r.y + r.h), 0, d.height);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  },
  down(p, e, app) {
    const r = this.rect;
    if (r && p.x >= r.x && p.y >= r.y && p.x <= r.x + r.w && p.y <= r.y + r.h) {
      this.drag = { mode: 'move', start: p, orig: { ...r } };
    } else {
      this.drag = { mode: 'new', a: p };
      this.rect = { x: Math.round(p.x), y: Math.round(p.y), w: 0, h: 0 };
    }
  },
  move(p, e, app) {
    const g = this.drag, d = app.doc;
    if (!g) return;
    if (g.mode === 'new') {
      const b = e.shiftKey ? constrain(g.a, p) : p;
      this.rect = this.clampRect(normRect(g.a, b), d);
    } else {
      const o = g.orig;
      this.rect = {
        x: clamp(Math.round(o.x + p.x - g.start.x), 0, d.width - o.w),
        y: clamp(Math.round(o.y + p.y - g.start.y), 0, d.height - o.h),
        w: o.w, h: o.h,
      };
    }
    app.setInfo(`W: ${this.rect.w}  H: ${this.rect.h}`);
  },
  up() {
    this.drag = null;
    if (this.rect && (this.rect.w < 2 || this.rect.h < 2)) this.rect = null;
  },
  key(e, app) {
    if (e.key === 'Enter') { this.apply(app); return true; }
    if (e.key === 'Escape' && this.rect) { this.cancel(app); return true; }
    return false;
  },
  apply(app) {
    const d = app.doc;
    if (this.drag) return; // still dragging the rect out
    let r = this.rect;
    if (!r || !d) { UI.toast('Drag on the image to choose a crop area first.'); return; }
    this.rect = null;
    // The document may have been resized/rotated since the rect was drawn.
    r = this.clampRect(r, d);
    if (r.w < 1 || r.h < 1) { app.requestRender(); return; }
    d.cropTo(r.x, r.y, r.w, r.h);
    d.commit('Crop');
    app.fitView(true);
  },
  cancel(app) { this.rect = null; this.drag = null; app.requestRender(); },
  overlay(ctx, app) {
    const r = this.rect;
    if (!r) return;
    const d = app.doc, z = d.view.zoom;
    const a = app.toScreen(0, 0), b = app.toScreen(r.x, r.y);
    const w = r.w * z, h = r.h * z;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.rect(a.x, a.y, d.width * z, d.height * z);
    ctx.rect(b.x, b.y, w, h);
    ctx.fill('evenodd');
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < 3; i++) {
      ctx.moveTo(b.x + (w * i) / 3, b.y); ctx.lineTo(b.x + (w * i) / 3, b.y + h);
      ctx.moveTo(b.x, b.y + (h * i) / 3); ctx.lineTo(b.x + w, b.y + (h * i) / 3);
    }
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.strokeRect(Math.round(b.x) + 0.5, Math.round(b.y) + 0.5, Math.round(w), Math.round(h));
    ctx.restore();
  },
};

/* ================= Eyedropper ================= */

Tools.eyedropper = {
  id: 'eyedropper', name: 'Eyedropper', hotkey: 'I', icon: 'eyedropper', cursor: 'crosshair',
  hint: 'Click to pick the foreground colour. Alt+click picks the background colour.',
  options: [{ id: 'sampleAll', label: 'Sample all layers', type: 'check', value: true }],
  down(p, e, app) { this.pick(p, e, app); },
  move(p, e, app) { this.pick(p, e, app); },
  pick(p, e, app) {
    const c = app.pickColor(p, app.opts.eyedropper.sampleAll);
    if (!c) return;
    if (e.altKey) app.bg = c; else app.fg = c;
    app.updateColors();
  },
};

/* ================= Painting: brush / eraser / clone ================= */

const _tipCache = new Map();
function makeTip(size, hardness, color) {
  const key = `${size}|${hardness}|${color}`;
  if (_tipCache.has(key)) return _tipCache.get(key);
  const d = Math.ceil(size) + 2;
  const c = createCanvas(d, d);
  const ctx = c.getContext('2d');
  const r = size / 2;
  if (size <= 1.5) {
    ctx.fillStyle = color;
    ctx.fillRect((d - 1) / 2, (d - 1) / 2, 1, 1);
  } else if (hardness >= 100) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(d / 2, d / 2, r, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const g = ctx.createRadialGradient(d / 2, d / 2, 0, d / 2, d / 2, r);
    g.addColorStop(0, rgba(color, 1));
    g.addColorStop(clamp(hardness / 100, 0, 0.99), rgba(color, 1));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, d, d);
  }
  if (_tipCache.size > 64) _tipCache.clear();
  _tipCache.set(key, c);
  return c;
}

class PaintStroke {
  /** o: {size, hardness, opacity (0..1), color, erase, clone: {src, ox, oy}} */
  constructor(app, layer, o) {
    const d = app.doc;
    this.doc = d;
    this.layer = layer;
    this.o = o;
    this.canvas = createCanvas(d.width, d.height);
    this.ctx = this.canvas.getContext('2d');
    /* With a selection, `canvas` stays unmasked and `masked` holds the clipped
     * copy; masking the stroke canvas in place would re-apply soft selection
     * edges on every overlapping stamp and erode them. */
    this.masked = d.selection ? createCanvas(d.width, d.height) : null;
    this.tip = makeTip(o.size, o.hardness, o.clone ? '#ffffff' : o.color);
    this.spacing = Math.max(0.5, o.size * 0.1);
    this.last = null;
    this.carry = 0;
    this.dirty = null;
    if (o.clone) this.dab = createCanvas(this.tip.width, this.tip.height);
    layer._render = (c) => {
      c.drawImage(layer.canvas, layer.x, layer.y);
      c.globalAlpha = o.opacity;
      c.globalCompositeOperation = o.erase ? 'destination-out' : 'source-over';
      c.drawImage(this.masked || this.canvas, 0, 0);
    };
  }

  stamp(x, y, pr) {
    const tw = this.tip.width;
    let w = tw, px, py;
    if (this.o.clone) {
      px = Math.round(x - tw / 2);
      py = Math.round(y - tw / 2);
      const dc = this.dab.getContext('2d');
      dc.globalCompositeOperation = 'source-over';
      dc.clearRect(0, 0, tw, tw);
      dc.drawImage(this.o.clone.src, px + this.o.clone.ox, py + this.o.clone.oy, tw, tw, 0, 0, tw, tw);
      dc.globalCompositeOperation = 'destination-in';
      dc.drawImage(this.tip, 0, 0);
      this.ctx.drawImage(this.dab, px, py);
    } else {
      w = Math.max(1, tw * pr);
      px = x - w / 2;
      py = y - w / 2;
      // A 1px tip must land on a whole pixel or it smears across four.
      if (tw <= 3 && w === tw) { px = Math.floor(x) - 1; py = Math.floor(y) - 1; }
      this.ctx.drawImage(this.tip, px, py, w, w);
    }
    const r = this.dirty;
    if (!r) this.dirty = { x0: px, y0: py, x1: px + w, y1: py + w };
    else {
      r.x0 = Math.min(r.x0, px); r.y0 = Math.min(r.y0, py);
      r.x1 = Math.max(r.x1, px + w); r.y1 = Math.max(r.y1, py + w);
    }
  }

  lineTo(x, y, pr = 1) {
    if (!this.last) {
      this.stamp(x, y, pr);
      this.last = { x, y, pr };
      this.flush();
      return;
    }
    const l = this.last;
    const dx = x - l.x, dy = y - l.y;
    const dist = Math.hypot(dx, dy);
    let d0 = this.spacing - this.carry;
    while (d0 <= dist) {
      const t = d0 / dist;
      this.stamp(l.x + dx * t, l.y + dy * t, l.pr + (pr - l.pr) * t);
      d0 += this.spacing;
    }
    this.carry = dist - (d0 - this.spacing);
    this.last = { x, y, pr };
    this.flush();
  }

  /** Refresh the selection-clipped copy of the freshly painted area. */
  flush() {
    const r = this.dirty;
    this.dirty = null;
    const sel = this.doc.selection;
    if (!r || !sel || !this.masked) return;
    const x = Math.floor(r.x0) - 1, y = Math.floor(r.y0) - 1;
    const w = Math.ceil(r.x1 - r.x0) + 3, h = Math.ceil(r.y1 - r.y0) + 3;
    const c = this.masked.getContext('2d');
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    c.clearRect(x, y, w, h);
    c.drawImage(this.canvas, 0, 0);
    c.globalCompositeOperation = 'destination-in';
    c.drawImage(sel, 0, 0);
    c.restore();
  }

  finish(label) {
    const l = this.layer, d = this.doc;
    l._render = null;
    const ctx = l.prepareForPaint(d);
    ctx.globalAlpha = this.o.opacity;
    ctx.globalCompositeOperation = this.o.erase ? 'destination-out' : 'source-over';
    ctx.drawImage(this.masked || this.canvas, -l.x, -l.y);
    d.commit(label);
  }

  cancel() {
    this.layer._render = null;
    this.doc.invalidate();
  }
}

function makePaintTool(def) {
  return Object.assign({
    cursor: 'crosshair', brushCursor: true, coalesce: true,
    stroke: null, lastPt: null,
    makeStroke() { return null; },
    down(p, e, app) {
      const l = requireLayer(app, true);
      if (!l) return;
      this.stroke = this.makeStroke(app, l, e, p);
      if (!this.stroke) return;
      if (e.shiftKey && this.lastPt && this.lastPt.doc === app.doc && this.lastPt.rev === app.doc.geomRev) {
        this.stroke.lineTo(this.lastPt.x, this.lastPt.y, 1);
      }
      this.stroke.lineTo(p.x, p.y, p.pressure);
      app.doc.invalidate();
    },
    move(p, e, app) {
      if (!this.stroke) return;
      this.stroke.lineTo(p.x, p.y, p.pressure);
      app.doc.invalidate();
    },
    up(p, e, app) {
      if (!this.stroke) return;
      this.lastPt = { x: p.x, y: p.y, doc: app.doc, rev: app.doc.geomRev };
      const s = this.stroke;
      this.stroke = null;
      s.finish(this.label);
    },
    cancel() {
      if (this.stroke) { this.stroke.cancel(); this.stroke = null; }
    },
  }, def);
}

Tools.brush = makePaintTool({
  id: 'brush', name: 'Brush', hotkey: 'B', icon: 'brush', label: 'Brush',
  hint: 'Paint with the foreground colour. Shift+click draws a straight line. [ and ] change the size. Pen pressure supported.',
  options: BRUSH_OPTS,
  makeStroke(app, l) {
    const o = app.opts.brush;
    return new PaintStroke(app, l, { size: o.size, hardness: o.hardness, opacity: o.opacity / 100, color: app.fg });
  },
});

Tools.eraser = makePaintTool({
  id: 'eraser', name: 'Eraser', hotkey: 'E', icon: 'eraser', label: 'Eraser',
  hint: 'Erase to transparency. Shift+click erases a straight line. [ and ] change the size.',
  options: BRUSH_OPTS,
  makeStroke(app, l) {
    const o = app.opts.eraser;
    return new PaintStroke(app, l, { size: o.size, hardness: o.hardness, opacity: o.opacity / 100, color: '#000000', erase: true });
  },
});

Tools.clone = makePaintTool({
  id: 'clone', name: 'Clone Stamp', hotkey: 'S', icon: 'clone', label: 'Clone Stamp',
  hint: 'Alt+click to set the source point, then paint to copy pixels from there.',
  options: [...BRUSH_OPTS,
    { id: 'aligned', label: 'Aligned', type: 'check', value: true },
    { id: 'sampleAll', label: 'Sample all layers', type: 'check', value: false }],
  source: null, offset: null,
  makeStroke(app, l, e, p) {
    if (e.altKey) {
      this.source = { x: p.x, y: p.y, doc: app.doc, rev: app.doc.geomRev };
      this.offset = null;
      UI.toast('Clone source set');
      return null;
    }
    if (!this.source || this.source.doc !== app.doc || this.source.rev !== app.doc.geomRev) {
      this.source = null;
      UI.toast('Alt+click to set a clone source first.');
      return null;
    }
    const o = app.opts.clone;
    if (!this.offset || !o.aligned) {
      this.offset = { x: Math.round(this.source.x - p.x), y: Math.round(this.source.y - p.y) };
    }
    const src = o.sampleAll ? cloneCanvas(app.doc.composite()) : app.doc.layerDocCanvas(l);
    return new PaintStroke(app, l, {
      size: o.size, hardness: o.hardness, opacity: o.opacity / 100, color: '#ffffff',
      clone: { src, ox: this.offset.x, oy: this.offset.y },
    });
  },
  overlay(ctx, app) {
    let q = null;
    if (this.stroke && app.hover && this.offset) q = { x: app.hover.x + this.offset.x, y: app.hover.y + this.offset.y };
    else if (this.source && this.source.doc === app.doc && this.source.rev === app.doc.geomRev && !this.stroke) q = this.source;
    if (!q) return;
    const s = app.toScreen(q.x, q.y);
    ctx.save();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,.6)';
    ctx.beginPath();
    ctx.moveTo(s.x - 8, s.y); ctx.lineTo(s.x + 8, s.y);
    ctx.moveTo(s.x, s.y - 8); ctx.lineTo(s.x, s.y + 8);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.restore();
  },
});

/* ================= Paint bucket ================= */

Tools.bucket = {
  id: 'bucket', name: 'Paint Bucket', hotkey: 'G', icon: 'bucket', cursor: 'crosshair',
  hint: 'Click to fill similar colours with the foreground colour.',
  options: [
    { id: 'tolerance', label: 'Tolerance', type: 'range', min: 0, max: 255, value: 32 },
    { id: 'opacity', label: 'Opacity', type: 'range', min: 1, max: 100, value: 100, unit: '%' },
    { id: 'contiguous', label: 'Contiguous', type: 'check', value: true },
    { id: 'sampleAll', label: 'Sample all layers', type: 'check', value: false },
  ],
  down(p, e, app) {
    const d = app.doc, l = requireLayer(app, true);
    if (!l) return;
    const x = Math.floor(p.x), y = Math.floor(p.y);
    if (x < 0 || y < 0 || x >= d.width || y >= d.height) return;
    const o = app.opts.bucket;
    const data = app.sampleData(o.sampleAll);
    const mask = Sel.floodMask(data.data, d.width, d.height, x, y, o.tolerance, o.contiguous);
    const fill = Sel.fromMask(mask, d.width, d.height, hexToRgb(app.fg));
    if (d.selection) {
      const fc = fill.getContext('2d');
      fc.globalCompositeOperation = 'destination-in';
      fc.drawImage(d.selection, 0, 0);
    }
    const ctx = l.prepareForPaint(d);
    ctx.globalAlpha = o.opacity / 100;
    ctx.drawImage(fill, -l.x, -l.y);
    d.commit('Paint Bucket');
  },
};

/* ================= Gradient ================= */

Tools.gradient = {
  id: 'gradient', name: 'Gradient', hotkey: 'G', icon: 'gradient', cursor: 'crosshair',
  hint: 'Drag to draw a gradient from the foreground to the background colour. Shift snaps to 45°.',
  options: [
    { id: 'type', label: 'Type', type: 'select', value: 'linear', options: [['linear', 'Linear'], ['radial', 'Radial']] },
    { id: 'colors', label: 'Colours', type: 'select', value: 'fgbg', options: [['fgbg', 'Foreground → Background'], ['fgtr', 'Foreground → Transparent']] },
    { id: 'reverse', label: 'Reverse', type: 'check', value: false },
    { id: 'opacity', label: 'Opacity', type: 'range', min: 1, max: 100, value: 100, unit: '%' },
  ],
  down(p, e, app) {
    const l = requireLayer(app, true);
    if (!l) return;
    const s = (this.s = { a: p, b: p, layer: l });
    l._render = (c) => {
      c.drawImage(l.canvas, l.x, l.y);
      if (Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) < 1) return;
      c.globalAlpha = app.opts.gradient.opacity / 100;
      c.drawImage(this.render(app, s.a, s.b), 0, 0);
    };
  },
  move(p, e, app) {
    if (!this.s) return;
    this.s.b = e.shiftKey ? constrain(this.s.a, p, true) : p;
    app.doc.invalidate();
  },
  up(p, e, app) {
    const s = this.s;
    this.s = null;
    if (!s) return;
    const d = app.doc, l = s.layer;
    l._render = null;
    if (Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) < 1) { d.invalidate(); return; }
    const g = this.render(app, s.a, s.b);
    const ctx = l.prepareForPaint(d);
    ctx.globalAlpha = app.opts.gradient.opacity / 100;
    ctx.drawImage(g, -l.x, -l.y);
    d.commit('Gradient');
  },
  render(app, a, b) {
    const d = app.doc, o = app.opts.gradient;
    if (!this.canvas || this.canvas.width !== d.width || this.canvas.height !== d.height) {
      this.canvas = createCanvas(d.width, d.height);
    }
    const ctx = this.canvas.getContext('2d');
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, d.width, d.height);
    const g = o.type === 'radial'
      ? ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, Math.hypot(b.x - a.x, b.y - a.y))
      : ctx.createLinearGradient(a.x, a.y, b.x, b.y);
    let c0 = rgba(app.fg, 1), c1 = o.colors === 'fgtr' ? rgba(app.fg, 0) : rgba(app.bg, 1);
    if (o.reverse) [c0, c1] = [c1, c0];
    g.addColorStop(0, c0);
    g.addColorStop(1, c1);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, d.width, d.height);
    if (d.selection) {
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(d.selection, 0, 0);
    }
    return this.canvas;
  },
  overlay(ctx, app) {
    if (!this.s) return;
    const a = app.toScreen(this.s.a.x, this.s.a.y), b = app.toScreen(this.s.b.x, this.s.b.y);
    ctx.save();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.stroke();
    for (const q of [a, b]) {
      ctx.beginPath(); ctx.arc(q.x, q.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#000'; ctx.stroke();
    }
    ctx.restore();
  },
  cancel(app) {
    if (this.s) { this.s.layer._render = null; this.s = null; app.doc?.invalidate(); }
  },
};

/* ================= Text ================= */

Tools.text = {
  id: 'text', name: 'Text', hotkey: 'T', icon: 'text', cursor: 'text',
  hint: 'Click to add text, or click an existing text layer to edit it.',
  options: [
    { id: 'font', label: 'Font', type: 'select', value: 'Arial', options: FONTS.map((f) => [f, f]) },
    { id: 'size', label: 'Size', type: 'range', min: 4, max: 400, value: 48, unit: 'px' },
    { id: 'bold', label: 'Bold', type: 'check', value: false },
    { id: 'italic', label: 'Italic', type: 'check', value: false },
  ],
  down(p, e, app) {
    const d = app.doc;
    const hit = [...d.layers].reverse().find((l) => l.type === 'text' && l.visible && l.containsPoint(p.x, p.y));
    Dialogs.text(hit || null, p);
  },
};

/* ================= Shapes ================= */

Tools.shape = {
  id: 'shape', name: 'Shape', hotkey: 'U', icon: 'shape', cursor: 'crosshair',
  hint: 'Drag to draw a shape on a new layer. Shift constrains proportions / angle.',
  options: [
    { id: 'shape', label: 'Shape', type: 'select', value: 'rect', options: [['rect', 'Rectangle'], ['rounded', 'Rounded rectangle'], ['ellipse', 'Ellipse'], ['line', 'Line'], ['arrow', 'Arrow']] },
    { id: 'fill', label: 'Fill (FG)', type: 'check', value: true },
    { id: 'stroke', label: 'Stroke (BG)', type: 'check', value: false },
    { id: 'width', label: 'Stroke', type: 'range', min: 1, max: 100, value: 4, unit: 'px' },
    { id: 'radius', label: 'Radius', type: 'range', min: 0, max: 300, value: 24, unit: 'px' },
  ],
  down(p) { this.s = { a: p, b: p }; },
  move(p, e, app) {
    if (!this.s) return;
    const line = ['line', 'arrow'].includes(app.opts.shape.shape);
    this.s.b = e.shiftKey ? constrain(this.s.a, p, line) : p;
    const r = normRect(this.s.a, this.s.b);
    app.setInfo(line ? `Length: ${Math.round(Math.hypot(r.w, r.h))}` : `W: ${Math.round(r.w)}  H: ${Math.round(r.h)}`);
  },
  up(p, e, app) {
    const s = this.s;
    this.s = null;
    if (!s || Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) < 2) return;
    const d = app.doc, o = app.opts.shape;
    const names = { rect: 'Rectangle', rounded: 'Rectangle', ellipse: 'Ellipse', line: 'Line', arrow: 'Arrow' };
    const layer = new Layer({ name: d.nextLayerName(names[o.shape]), canvas: createCanvas(d.width, d.height) });
    this.draw(layer.canvas.getContext('2d'), s.a, s.b, o, app);
    d.insertLayer(layer);
    d.commit('Shape');
  },
  draw(ctx, a, b, o, app) {
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (o.shape === 'line' || o.shape === 'arrow') {
      ctx.strokeStyle = app.fg;
      ctx.fillStyle = app.fg;
      ctx.lineWidth = o.width;
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const head = Math.max(10, o.width * 3.5);
      const end = o.shape === 'arrow' ? { x: b.x - Math.cos(ang) * head * 0.6, y: b.y - Math.sin(ang) * head * 0.6 } : b;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(end.x, end.y); ctx.stroke();
      if (o.shape === 'arrow') {
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - Math.cos(ang - 0.45) * head, b.y - Math.sin(ang - 0.45) * head);
        ctx.lineTo(b.x - Math.cos(ang + 0.45) * head, b.y - Math.sin(ang + 0.45) * head);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      return;
    }
    const r = normRect(a, b);
    ctx.beginPath();
    if (o.shape === 'ellipse') ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
    else if (o.shape === 'rounded') ctx.roundRect(r.x, r.y, r.w, r.h, Math.min(o.radius, r.w / 2, r.h / 2));
    else ctx.rect(r.x, r.y, r.w, r.h);
    if (o.fill || !o.stroke) { ctx.fillStyle = app.fg; ctx.fill(); }
    if (o.stroke) {
      ctx.lineJoin = o.shape === 'rect' ? 'miter' : 'round';
      ctx.lineWidth = o.width;
      ctx.strokeStyle = app.bg;
      ctx.stroke();
    }
    ctx.restore();
  },
  overlay(ctx, app) {
    if (!this.s) return;
    const v = app.doc.view;
    ctx.save();
    ctx.translate(v.x, v.y);
    ctx.scale(v.zoom, v.zoom);
    ctx.globalAlpha = 0.85;
    this.draw(ctx, this.s.a, this.s.b, app.opts.shape, app);
    ctx.restore();
  },
  cancel() { this.s = null; },
};

/* ================= Hand / Zoom ================= */

Tools.hand = {
  id: 'hand', name: 'Hand', hotkey: 'H', icon: 'hand', cursor: 'grab',
  hint: 'Drag to pan. Hold Space with any tool to pan temporarily.',
  options: [
    { type: 'button', label: 'Fit Screen', action: () => App.run('fitScreen') },
    { type: 'button', label: '100%', action: () => App.run('actualPixels') },
  ],
};

Tools.zoom = {
  id: 'zoom', name: 'Zoom', hotkey: 'Z', icon: 'zoom', cursor: 'zoom-in',
  hint: 'Click to zoom in, Alt+click to zoom out. The mouse wheel also zooms.',
  options: [
    { type: 'button', label: 'Fit Screen', action: () => App.run('fitScreen') },
    { type: 'button', label: '100%', action: () => App.run('actualPixels') },
  ],
  down(p, e, app) { app.zoomStep(e.altKey ? -1 : 1, p.sx, p.sy); },
};

/* ================= Free transform (not in the toolbar) ================= */

class TransformSession {
  static create(doc) {
    const l = doc.activeLayer;
    if (!l) return null;
    const s = new TransformSession();
    s.doc = doc;
    s.layer = l;
    if (doc.selection) {
      const full = doc.layerDocCanvas(l);
      const fc = full.getContext('2d');
      fc.globalCompositeOperation = 'destination-in';
      fc.drawImage(doc.selection, 0, 0);
      const b = contentBounds(full);
      if (!b) return null;
      s.src = cropCanvas(full, b.x, b.y, b.w, b.h);
      s.srcMask = cropCanvas(doc.selection, b.x, b.y, b.w, b.h);
      s.base = cloneCanvas(l.canvas);
      const bc = s.base.getContext('2d');
      bc.globalCompositeOperation = 'destination-out';
      bc.drawImage(doc.selection, -l.x, -l.y);
      s.bounds = b;
    } else {
      const b = contentBounds(l.canvas);
      if (!b) return null;
      s.src = cropCanvas(l.canvas, b.x, b.y, b.w, b.h);
      s.base = null;
      s.bounds = { x: b.x + l.x, y: b.y + l.y, w: b.w, h: b.h };
    }
    s.w = s.bounds.w;
    s.h = s.bounds.h;
    s.cx = s.bounds.x + s.w / 2;
    s.cy = s.bounds.y + s.h / 2;
    s.sx = 1;
    s.sy = 1;
    s.angle = 0;
    l._render = (c) => {
      if (s.base) c.drawImage(s.base, l.x, l.y);
      s.drawSrc(c, s.src);
    };
    doc.invalidate();
    return s;
  }

  drawSrc(c, img) {
    c.save();
    c.translate(this.cx, this.cy);
    c.rotate(this.angle);
    c.scale(this.sx, this.sy);
    c.imageSmoothingQuality = 'high';
    c.drawImage(img, -this.w / 2, -this.h / 2);
    c.restore();
  }

  toLocal(p, st = this) {
    const dx = p.x - st.cx, dy = p.y - st.cy;
    const cos = Math.cos(-st.angle), sin = Math.sin(-st.angle);
    return { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
  }

  corners() {
    const W = this.w * this.sx, H = this.h * this.sy;
    const cos = Math.cos(this.angle), sin = Math.sin(this.angle);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([hx, hy]) => {
      const lx = (hx * W) / 2, ly = (hy * H) / 2;
      return { x: this.cx + lx * cos - ly * sin, y: this.cy + lx * sin + ly * cos };
    });
  }

  handles() {
    const W = this.w * this.sx, H = this.h * this.sy;
    const cos = Math.cos(this.angle), sin = Math.sin(this.angle);
    const out = [];
    for (const hx of [-1, 0, 1]) for (const hy of [-1, 0, 1]) {
      if (!hx && !hy) continue;
      const lx = (hx * W) / 2, ly = (hy * H) / 2;
      out.push({ hx, hy, x: this.cx + lx * cos - ly * sin, y: this.cy + lx * sin + ly * cos });
    }
    return out;
  }

  hit(p, zoom) {
    const tol = 7 / zoom;
    for (const h of this.handles()) {
      if (Math.abs(p.x - h.x) <= tol && Math.abs(p.y - h.y) <= tol) return { kind: 'scale', hx: h.hx, hy: h.hy };
    }
    const q = this.toLocal(p);
    const W = Math.abs(this.w * this.sx), H = Math.abs(this.h * this.sy);
    if (Math.abs(q.x) <= W / 2 && Math.abs(q.y) <= H / 2) return { kind: 'move' };
    return { kind: 'rotate' };
  }

  cursorFor(h) {
    if (h.kind === 'move') return 'move';
    if (h.kind === 'rotate') return 'alias';
    if (h.hx && h.hy) return h.hx === h.hy ? 'nwse-resize' : 'nesw-resize';
    return h.hx ? 'ew-resize' : 'ns-resize';
  }

  begin(p, app) {
    this.drag = {
      hit: this.hit(p, app.doc.view.zoom), start: p,
      st: { cx: this.cx, cy: this.cy, sx: this.sx, sy: this.sy, angle: this.angle },
    };
  }

  dragTo(p, e) {
    const g = this.drag;
    if (!g) return;
    const st = g.st;
    if (g.hit.kind === 'move') {
      this.cx = st.cx + p.x - g.start.x;
      this.cy = st.cy + p.y - g.start.y;
    } else if (g.hit.kind === 'rotate') {
      const a0 = Math.atan2(g.start.y - st.cy, g.start.x - st.cx);
      const a1 = Math.atan2(p.y - st.cy, p.x - st.cx);
      let ang = st.angle + a1 - a0;
      if (e.shiftKey) ang = Math.round(ang / (Math.PI / 12)) * (Math.PI / 12);
      this.angle = ang;
    } else {
      const { hx, hy } = g.hit;
      const q = this.toLocal(p, st);
      const W = this.w * st.sx, H = this.h * st.sy;
      const ax = (-hx * W) / 2, ay = (-hy * H) / 2;
      let nW = hx ? (q.x - ax) * hx : W;
      let nH = hy ? (q.y - ay) * hy : H;
      if (e.shiftKey && hx && hy) {
        const k = Math.abs(nW / W) > Math.abs(nH / H) ? nW / W : nH / H;
        nW = W * k;
        nH = H * k;
      }
      if (Math.abs(nW) < 1) nW = nW < 0 ? -1 : 1;
      if (Math.abs(nH) < 1) nH = nH < 0 ? -1 : 1;
      const lcx = hx ? ax + (hx * nW) / 2 : 0;
      const lcy = hy ? ay + (hy * nH) / 2 : 0;
      const cos = Math.cos(st.angle), sin = Math.sin(st.angle);
      this.cx = st.cx + lcx * cos - lcy * sin;
      this.cy = st.cy + lcx * sin + lcy * cos;
      this.sx = nW / this.w;
      this.sy = nH / this.h;
    }
    this.doc.invalidate();
  }

  info() {
    const deg = ((this.angle * 180) / Math.PI) % 360;
    return `W: ${Math.round(this.sx * 100)}%  H: ${Math.round(this.sy * 100)}%  Angle: ${deg.toFixed(1)}°`;
  }

  commit() {
    const l = this.layer, d = this.doc;
    l._render = null;
    if (this.cx === this.bounds.x + this.w / 2 && this.cy === this.bounds.y + this.h / 2 &&
        this.sx === 1 && this.sy === 1 && this.angle === 0) {
      d.invalidate();
      return false;
    }
    const cs = this.corners();
    let x0 = Math.floor(Math.min(...cs.map((c) => c.x))), y0 = Math.floor(Math.min(...cs.map((c) => c.y)));
    let x1 = Math.ceil(Math.max(...cs.map((c) => c.x))), y1 = Math.ceil(Math.max(...cs.map((c) => c.y)));
    if (this.base) {
      x0 = Math.min(x0, l.x); y0 = Math.min(y0, l.y);
      x1 = Math.max(x1, l.x + this.base.width); y1 = Math.max(y1, l.y + this.base.height);
    }
    const c = createCanvas(x1 - x0, y1 - y0);
    const ctx = c.getContext('2d');
    if (this.base) ctx.drawImage(this.base, l.x - x0, l.y - y0);
    ctx.translate(-x0, -y0);
    this.drawSrc(ctx, this.src);
    if (l.type === 'text') l.rasterize();
    l.canvas = c;
    l.x = x0;
    l.y = y0;
    if (this.srcMask) {
      const m = createCanvas(d.width, d.height);
      this.drawSrc(m.getContext('2d'), this.srcMask);
      d.setSelection(m);
    }
    d.commit('Free Transform');
    return true;
  }

  cancel() {
    this.layer._render = null;
    this.doc.invalidate();
  }

  draw(ctx, app) {
    const cs = this.corners().map((c) => app.toScreen(c.x, c.y));
    ctx.save();
    ctx.beginPath();
    cs.forEach((c, i) => (i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)));
    ctx.closePath();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = '#2f8ae0';
    ctx.lineWidth = 1;
    ctx.stroke();
    for (const h of this.handles()) {
      const s = app.toScreen(h.x, h.y);
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#2f8ae0';
      ctx.fillRect(s.x - 4, s.y - 4, 8, 8);
      ctx.strokeRect(s.x - 4 + 0.5, s.y - 4 + 0.5, 7, 7);
    }
    const c = app.toScreen(this.cx, this.cy);
    ctx.beginPath();
    ctx.arc(c.x, c.y, 3, 0, Math.PI * 2);
    ctx.strokeStyle = '#2f8ae0';
    ctx.stroke();
    ctx.restore();
  }
}

Tools.transform = {
  id: 'transform', name: 'Free Transform', hidden: true, cursor: 'default',
  hint: 'Drag a handle to scale (Shift keeps proportions), drag outside to rotate (Shift snaps 15°), drag inside to move. Enter applies, Esc cancels.',
  options: [
    { type: 'info', id: 'transform-info', text: () => App.transform?.info() || '' },
    { type: 'sep' },
    { type: 'button', label: 'Apply', primary: true, action: () => App.applyTransform() },
    { type: 'button', label: 'Cancel', action: () => App.cancelTransform() },
  ],
  down(p, e, app) { app.transform?.begin(p, app); },
  move(p, e, app) {
    app.transform?.dragTo(p, e);
    const info = $('#opt-transform-info');
    if (info && app.transform) info.textContent = app.transform.info();
  },
  up(p, e, app) { if (app.transform) app.transform.drag = null; },
  hover(p, e, app) {
    if (app.transform) app.setCursor(app.transform.cursorFor(app.transform.hit(p, app.doc.view.zoom)));
  },
  overlay(ctx, app) { app.transform?.draw(ctx, app); },
  key(e, app) {
    if (e.key === 'Enter') { app.applyTransform(); return true; }
    if (e.key === 'Escape') { app.cancelTransform(); return true; }
    return false;
  },
  cancel(app) { app.cancelTransform(); },
  deactivate(app) { if (app.transform) app.applyTransform(false); },
};

const TOOL_ORDER = ['move', 'marquee', 'ellipse', 'lasso', 'wand', 'crop', 'eyedropper', 'brush', 'eraser', 'clone', 'bucket', 'gradient', 'text', 'shape', 'hand', 'zoom'];
