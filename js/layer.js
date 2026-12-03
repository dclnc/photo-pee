'use strict';
/* A layer is a canvas positioned at (x, y) in document space.
 *
 * Copy-on-write rule: history snapshots share layer canvases, so a canvas
 * must never be drawn into once it might be in a snapshot. Every pixel edit
 * goes through mutable() / coverRect() / prepareForPaint(), which swap in a
 * fresh canvas first. */

const BLEND_MODES = [
  ['source-over', 'Normal'],
  ['multiply', 'Multiply'],
  ['screen', 'Screen'],
  ['overlay', 'Overlay'],
  ['darken', 'Darken'],
  ['lighten', 'Lighten'],
  ['color-dodge', 'Color Dodge'],
  ['color-burn', 'Color Burn'],
  ['hard-light', 'Hard Light'],
  ['soft-light', 'Soft Light'],
  ['difference', 'Difference'],
  ['exclusion', 'Exclusion'],
  ['hue', 'Hue'],
  ['saturation', 'Saturation'],
  ['color', 'Color'],
  ['luminosity', 'Luminosity'],
];

const FONTS = [
  'Arial', 'Helvetica', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Segoe UI', 'Georgia',
  'Times New Roman', 'Garamond', 'Courier New', 'Consolas', 'Impact', 'Comic Sans MS',
  'system-ui', 'serif', 'sans-serif', 'monospace', 'cursive',
];

class Layer {
  constructor(o = {}) {
    this.id = o.id ?? uid();
    this.name = o.name ?? 'Layer';
    this.canvas = o.canvas ?? createCanvas(1, 1);
    this.x = Math.round(o.x ?? 0);
    this.y = Math.round(o.y ?? 0);
    this.visible = o.visible ?? true;
    this.opacity = o.opacity ?? 1;
    this.blend = o.blend ?? 'source-over';
    this.type = o.type ?? 'raster';
    this.text = o.text ? { ...o.text } : null;
    /* Optional live-preview renderer used by tools: (ctx) => void, draws the
     * whole layer in document space instead of the stored canvas. */
    this._render = null;
  }

  get width() { return this.canvas.width; }
  get height() { return this.canvas.height; }

  snapshot() {
    return {
      id: this.id, name: this.name, canvas: this.canvas, x: this.x, y: this.y,
      visible: this.visible, opacity: this.opacity, blend: this.blend,
      type: this.type, text: this.text ? { ...this.text } : null,
    };
  }

  static fromSnapshot(s) { return new Layer(s); }

  /** Replace the canvas with a private copy and return its context. */
  mutable() {
    this.canvas = cloneCanvas(this.canvas);
    return this.canvas.getContext('2d');
  }

  /** Grow (always copying) the canvas so it covers the given doc-space rect. */
  coverRect(x0, y0, x1, y1) {
    const lx0 = Math.min(this.x, Math.floor(x0));
    const ly0 = Math.min(this.y, Math.floor(y0));
    const lx1 = Math.max(this.x + this.canvas.width, Math.ceil(x1));
    const ly1 = Math.max(this.y + this.canvas.height, Math.ceil(y1));
    const c = createCanvas(lx1 - lx0, ly1 - ly0);
    const ctx = c.getContext('2d');
    ctx.drawImage(this.canvas, this.x - lx0, this.y - ly0);
    this.canvas = c;
    this.x = lx0;
    this.y = ly0;
    return ctx;
  }

  /** Get a fresh context covering the whole document, ready for painting.
   * Draw in doc coordinates by offsetting with (-layer.x, -layer.y). */
  prepareForPaint(doc) {
    if (this.type === 'text') this.rasterize();
    return this.coverRect(0, 0, doc.width, doc.height);
  }

  rasterize() {
    this.type = 'raster';
    this.text = null;
  }

  containsPoint(px, py) {
    return px >= this.x && py >= this.y && px < this.x + this.width && py < this.y + this.height;
  }

  alphaAt(px, py) {
    const lx = Math.floor(px - this.x), ly = Math.floor(py - this.y);
    if (lx < 0 || ly < 0 || lx >= this.width || ly >= this.height) return 0;
    return this.canvas.getContext('2d').getImageData(lx, ly, 1, 1).data[3];
  }

  static fontString(t) {
    const fam = /\s/.test(t.font) && !/^["']/.test(t.font) ? `"${t.font}"` : t.font;
    return `${t.italic ? 'italic ' : ''}${t.bold ? 'bold ' : ''}${t.size}px ${fam}, sans-serif`;
  }

  /** Re-render a text layer's canvas from its text properties. */
  renderText() {
    const t = this.text;
    const m = Layer._measure || (Layer._measure = createCanvas(1, 1).getContext('2d'));
    const font = Layer.fontString(t);
    m.font = font;
    const lines = (t.text || '').split('\n');
    const lh = Math.round(t.size * 1.25);
    const widths = lines.map((s) => m.measureText(s).width);
    const maxW = Math.max(1, ...widths);
    const pad = Math.ceil(t.size * 0.3);
    const c = createCanvas(Math.ceil(maxW) + pad * 2, lh * lines.length + pad * 2);
    const ctx = c.getContext('2d');
    ctx.font = font;
    ctx.fillStyle = t.color;
    ctx.textBaseline = 'middle';
    lines.forEach((s, i) => {
      let x = pad;
      if (t.align === 'center') x = pad + (maxW - widths[i]) / 2;
      else if (t.align === 'right') x = pad + maxW - widths[i];
      ctx.fillText(s, x, pad + lh * i + lh / 2);
    });
    this.canvas = c;
  }
}
