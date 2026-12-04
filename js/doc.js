'use strict';
/* A document: size, layer stack, selection, view state and undo history.
 * History entries are full snapshots that share (immutable) canvases. */

const MAX_HISTORY = 40;
/* Rough cap on memory held by undo snapshots (RGBA canvases), oldest dropped first. */
const MAX_HISTORY_BYTES = 1024 * 1024 * 1024;

class Doc {
  constructor(width, height, name = 'Untitled') {
    this.id = uid();
    this.name = name;
    this.width = Math.round(width);
    this.height = Math.round(height);
    this.layers = [];
    this.activeIndex = 0;
    this.selection = null;
    this.selInfo = null;
    this.history = [];
    this.historyIndex = -1;
    this.modified = false;
    this.dirty = true;
    this.view = { zoom: 1, x: 0, y: 0 };
    this._comp = null;
    this._tmp = null;
    /* Bumped whenever document coordinates change meaning (crop, resize,
     * rotate…), so tools can drop remembered points. */
    this.geomRev = 0;
  }

  static create(w, h, name, fill) {
    const d = new Doc(w, h, name);
    const c = createCanvas(w, h);
    if (fill) {
      const ctx = c.getContext('2d');
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, w, h);
    }
    d.layers.push(new Layer({ name: fill ? 'Background' : 'Layer 1', canvas: c }));
    d.commit('New Document', true);
    return d;
  }

  static fromCanvas(canvas, name) {
    const d = new Doc(canvas.width, canvas.height, name);
    d.layers.push(new Layer({ name: 'Background', canvas }));
    d.commit('Open', true);
    return d;
  }

  get activeLayer() { return this.layers[this.activeIndex] || null; }

  nextLayerName(prefix = 'Layer') {
    const names = new Set(this.layers.map((l) => l.name));
    let n = this.layers.filter((l) => l.name.startsWith(prefix)).length + 1;
    while (names.has(`${prefix} ${n}`)) n++;
    return `${prefix} ${n}`;
  }

  insertLayer(layer, index = this.activeIndex + 1) {
    this.layers.splice(index, 0, layer);
    this.activeIndex = index;
  }

  setSelection(canvas) {
    if (!canvas) {
      this.selection = null;
      this.selInfo = null;
      return;
    }
    const info = Sel.analyze(canvas);
    this.selection = info.empty ? null : canvas;
    this.selInfo = info.empty ? null : info;
  }

  /* ---------- history ---------- */

  snapshot(label) {
    return {
      label,
      width: this.width,
      height: this.height,
      activeIndex: this.activeIndex,
      selection: this.selection,
      selInfo: this.selInfo,
      layers: this.layers.map((l) => l.snapshot()),
    };
  }

  restore(s) {
    this.width = s.width;
    this.height = s.height;
    this.layers = s.layers.map((l) => Layer.fromSnapshot(l));
    this.activeIndex = Math.min(s.activeIndex, this.layers.length - 1);
    this.selection = s.selection;
    this.selInfo = s.selInfo;
    this.invalidate();
  }

  commit(label, initial = false) {
    this.history.length = this.historyIndex + 1;
    this.history.push(this.snapshot(label));
    if (this.history.length > MAX_HISTORY) this.history.shift();
    // Keep at least the current state and one step back, whatever their size.
    while (this.history.length > 2 && this.historyBytes() > MAX_HISTORY_BYTES) this.history.shift();
    this.historyIndex = this.history.length - 1;
    if (initial) this.markSaved();
    else this.modified = true;
    this.invalidate();
    if (typeof App !== 'undefined') App.onDocChanged(this);
  }

  /** Estimated memory held by history; canvases shared between snapshots count once. */
  historyBytes() {
    const seen = new Set();
    let bytes = 0;
    const add = (c) => {
      if (!c || seen.has(c)) return;
      seen.add(c);
      bytes += c.width * c.height * 4;
    };
    for (const s of this.history) {
      add(s.selection);
      for (const l of s.layers) add(l.canvas);
    }
    return bytes;
  }

  /** Remember the current history state as the saved one. */
  markSaved() {
    this.savedSnapshot = this.history[this.historyIndex];
    this.modified = false;
  }

  get canUndo() { return this.historyIndex > 0; }
  get canRedo() { return this.historyIndex < this.history.length - 1; }

  jumpTo(i) {
    if (i < 0 || i >= this.history.length || i === this.historyIndex) return;
    const w = this.width, h = this.height;
    this.historyIndex = i;
    this.restore(this.history[i]);
    this.geomRev++;
    this.modified = this.history[i] !== this.savedSnapshot;
    if (typeof App !== 'undefined') {
      App.onDocChanged(this);
      // The old pan/zoom is meaningless once the document size changes.
      if ((w !== this.width || h !== this.height) && App.doc === this) App.fitView(true);
    }
  }

  undo() { this.jumpTo(this.historyIndex - 1); }
  redo() { this.jumpTo(this.historyIndex + 1); }

  /* ---------- compositing ---------- */

  invalidate() { this.dirty = true; }

  tmpCanvas() {
    if (!this._tmp || this._tmp.width !== this.width || this._tmp.height !== this.height) {
      this._tmp = createCanvas(this.width, this.height);
    }
    return this._tmp;
  }

  composite() {
    if (this._comp && !this.dirty && this._comp.width === this.width && this._comp.height === this.height) {
      return this._comp;
    }
    if (!this._comp || this._comp.width !== this.width || this._comp.height !== this.height) {
      this._comp = createCanvas(this.width, this.height);
    }
    const ctx = this._comp.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, this.width, this.height);
    for (const l of this.layers) if (l.visible) this.drawLayer(ctx, l);
    this.dirty = false;
    return this._comp;
  }

  drawLayer(ctx, l) {
    ctx.save();
    ctx.globalAlpha = l.opacity;
    ctx.globalCompositeOperation = l.blend;
    if (l._render) {
      const t = this.tmpCanvas();
      const tc = t.getContext('2d');
      tc.setTransform(1, 0, 0, 1, 0, 0);
      tc.globalAlpha = 1;
      tc.globalCompositeOperation = 'source-over';
      tc.clearRect(0, 0, t.width, t.height);
      tc.save();
      l._render(tc);
      tc.restore();
      ctx.drawImage(t, 0, 0);
    } else {
      ctx.drawImage(l.canvas, l.x, l.y);
    }
    ctx.restore();
  }

  /** A fresh doc-sized canvas showing just one layer's pixels (ignoring opacity). */
  layerDocCanvas(l) {
    const c = createCanvas(this.width, this.height);
    c.getContext('2d').drawImage(l.canvas, l.x, l.y);
    return c;
  }

  /* ---------- geometry ---------- */

  resizeCanvas(w, h, ox, oy) {
    for (const l of this.layers) { l.x += ox; l.y += oy; }
    if (this.selection) this.setSelection(Sel.translate(this.selection, ox, oy, w, h));
    this.width = w;
    this.height = h;
    this.geomRev++;
    if (this.selection && (this.selection.width !== w || this.selection.height !== h)) this.setSelection(null);
    this.invalidate();
  }

  cropTo(x, y, w, h) {
    this.resizeCanvas(w, h, -x, -y);
    for (const l of this.layers) {
      if (l.type === 'text') continue;
      const c = createCanvas(w, h);
      c.getContext('2d').drawImage(l.canvas, l.x, l.y);
      l.canvas = c;
      l.x = 0;
      l.y = 0;
    }
    this.invalidate();
  }

  scaleTo(nw, nh) {
    this.geomRev++;
    const sx = nw / this.width, sy = nh / this.height;
    for (const l of this.layers) {
      if (l.type === 'text') l.rasterize();
      const nx = Math.round(l.x * sx), ny = Math.round(l.y * sy);
      const w = Math.max(1, Math.round((l.x + l.width) * sx) - nx);
      const h = Math.max(1, Math.round((l.y + l.height) * sy) - ny);
      const c = createCanvas(w, h);
      const ctx = c.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(l.canvas, 0, 0, w, h);
      l.canvas = c;
      l.x = nx;
      l.y = ny;
    }
    if (this.selection) {
      const c = createCanvas(nw, nh);
      c.getContext('2d').drawImage(this.selection, 0, 0, nw, nh);
      this.setSelection(c);
    }
    this.width = nw;
    this.height = nh;
    this.invalidate();
  }

  static transformCanvas(c, kind) {
    const w = c.width, h = c.height;
    const swap = kind === 'cw' || kind === 'ccw';
    const out = createCanvas(swap ? h : w, swap ? w : h);
    const ctx = out.getContext('2d');
    switch (kind) {
      case 'cw': ctx.translate(h, 0); ctx.rotate(Math.PI / 2); break;
      case 'ccw': ctx.translate(0, w); ctx.rotate(-Math.PI / 2); break;
      case '180': ctx.translate(w, h); ctx.rotate(Math.PI); break;
      case 'flipH': ctx.translate(w, 0); ctx.scale(-1, 1); break;
      case 'flipV': ctx.translate(0, h); ctx.scale(1, -1); break;
    }
    ctx.drawImage(c, 0, 0);
    return out;
  }

  /** Rotate or flip the entire document. kind: cw|ccw|180|flipH|flipV */
  transformAll(kind) {
    this.geomRev++;
    const W = this.width, H = this.height;
    for (const l of this.layers) {
      if (l.type === 'text') l.rasterize();
      const lw = l.width, lh = l.height, x = l.x, y = l.y;
      l.canvas = Doc.transformCanvas(l.canvas, kind);
      switch (kind) {
        case 'cw': l.x = H - (y + lh); l.y = x; break;
        case 'ccw': l.x = y; l.y = W - (x + lw); break;
        case '180': l.x = W - (x + lw); l.y = H - (y + lh); break;
        case 'flipH': l.x = W - (x + lw); break;
        case 'flipV': l.y = H - (y + lh); break;
      }
    }
    if (this.selection) this.setSelection(Doc.transformCanvas(this.selection, kind));
    if (kind === 'cw' || kind === 'ccw') { this.width = H; this.height = W; }
    this.invalidate();
  }
}
