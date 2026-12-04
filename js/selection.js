'use strict';
/* Selections are document-sized canvases whose alpha channel is the mask
 * (white where selected). Like layers, they are treated as immutable: every
 * operation returns a new canvas. */

const Sel = {
  /** Build a mask by filling a path drawn by `draw(ctx)`. */
  shape(w, h, draw) {
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    draw(ctx);
    ctx.fill();
    return c;
  },

  all(w, h) {
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    return c;
  },

  /** Combine an existing selection with a new shape. mode: replace|add|subtract|intersect */
  combine(old, shape, mode) {
    if (mode === 'replace') return shape;
    // Subtracting from / intersecting with nothing leaves nothing.
    if (!old) return mode === 'add' ? shape : null;
    const c = cloneCanvas(old);
    const ctx = c.getContext('2d');
    ctx.globalCompositeOperation =
      mode === 'add' ? 'source-over' : mode === 'subtract' ? 'destination-out' : 'destination-in';
    ctx.drawImage(shape, 0, 0);
    return c;
  },

  invert(sel, w, h) {
    const c = Sel.all(w, h);
    if (sel) {
      const ctx = c.getContext('2d');
      ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(sel, 0, 0);
    }
    return c;
  },

  translate(sel, dx, dy, w, h) {
    const c = createCanvas(w, h);
    c.getContext('2d').drawImage(sel, dx, dy);
    return c;
  },

  /** Selection from a layer's opaque pixels. */
  fromAlpha(layer, w, h) {
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');
    ctx.drawImage(layer.canvas, layer.x, layer.y);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    return c;
  },

  /** Canvas from a 0/1 mask, filled with the given color. */
  fromMask(mask, w, h, rgb = { r: 255, g: 255, b: 255 }) {
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    const d = img.data;
    for (let i = 0, p = 0; i < mask.length; i++, p += 4) {
      if (mask[i]) {
        d[p] = rgb.r; d[p + 1] = rgb.g; d[p + 2] = rgb.b; d[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  },

  /** The selection mask positioned in a layer's own coordinate space. */
  forLayer(sel, layer) {
    const c = createCanvas(layer.width, layer.height);
    c.getContext('2d').drawImage(sel, -layer.x, -layer.y);
    return c;
  },

  /** Flood-fill / colour-range mask. Returns Uint8Array(w*h) of 0/1. */
  floodMask(d, w, h, sx, sy, tol, contiguous) {
    const mask = new Uint8Array(w * h);
    const p0 = (sy * w + sx) * 4;
    const r0 = d[p0], g0 = d[p0 + 1], b0 = d[p0 + 2], a0 = d[p0 + 3];
    const match = (i) => {
      const p = i * 4;
      return Math.abs(d[p] - r0) <= tol && Math.abs(d[p + 1] - g0) <= tol &&
        Math.abs(d[p + 2] - b0) <= tol && Math.abs(d[p + 3] - a0) <= tol;
    };
    if (!contiguous) {
      for (let i = 0; i < w * h; i++) if (match(i)) mask[i] = 1;
      return mask;
    }
    const stack = [sx, sy];
    while (stack.length) {
      const y = stack.pop(), x = stack.pop();
      const row = y * w;
      if (mask[row + x] || !match(row + x)) continue;
      let l = x, r = x;
      while (l > 0 && !mask[row + l - 1] && match(row + l - 1)) l--;
      while (r < w - 1 && !mask[row + r + 1] && match(row + r + 1)) r++;
      for (let k = l; k <= r; k++) mask[row + k] = 1;
      for (const ny of [y - 1, y + 1]) {
        if (ny < 0 || ny >= h) continue;
        const nrow = ny * w;
        let inSpan = false;
        for (let k = l; k <= r; k++) {
          const ok = !mask[nrow + k] && match(nrow + k);
          if (ok && !inSpan) { stack.push(k, ny); inSpan = true; }
          else if (!ok) inSpan = false;
        }
      }
    }
    return mask;
  },

  /** Compute the outline (for marching ants) and bounds of a selection. */
  analyze(sel) {
    const w = sel.width, h = sel.height;
    const d = getImageData(sel).data;
    const inside = new Uint8Array(w * h);
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        if (d[i * 4 + 3] >= 128) {
          inside[i] = 1;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          maxY = y;
        }
      }
    }
    if (maxX < 0) return { empty: true, segs: new Int32Array(0), bounds: null };
    const segs = [];
    // Horizontal edges between row y-1 and row y.
    for (let y = minY; y <= maxY + 1; y++) {
      let start = -1;
      for (let x = minX; x <= maxX + 1; x++) {
        const a = y > 0 && x <= maxX ? inside[(y - 1) * w + x] : 0;
        const b = y < h && x <= maxX ? inside[y * w + x] : 0;
        const edge = a !== b;
        if (edge && start < 0) start = x;
        else if (!edge && start >= 0) { segs.push(start, y, x, y); start = -1; }
      }
    }
    // Vertical edges between column x-1 and column x.
    for (let x = minX; x <= maxX + 1; x++) {
      let start = -1;
      for (let y = minY; y <= maxY + 1; y++) {
        const a = x > 0 && y <= maxY ? inside[y * w + x - 1] : 0;
        const b = x < w && y <= maxY ? inside[y * w + x] : 0;
        const edge = a !== b;
        if (edge && start < 0) start = y;
        else if (!edge && start >= 0) { segs.push(x, start, x, y); start = -1; }
      }
    }
    return {
      empty: false,
      segs: Int32Array.from(segs),
      bounds: { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 },
    };
  },

  /** Feather (blur) or expand / contract (exact dilate / erode by `radius` px). */
  modify(sel, kind, radius) {
    const w = sel.width, h = sel.height;
    const img = getImageData(sel);
    const c = createCanvas(w, h);
    if (kind === 'feather') {
      const out = Filters.gaussianBlur.apply(img, { radius: radius / 2 });
      const d = out.data;
      for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 255;
      c.getContext('2d').putImageData(out, 0, 0);
      return c;
    }
    const r = Math.max(1, Math.round(radius));
    const expand = kind === 'expand';
    const d = img.data;
    // Binary mask; for contract we dilate the unselected area instead.
    let cur = new Uint8Array(w * h);
    for (let i = 0; i < cur.length; i++) cur[i] = (d[i * 4 + 3] >= 128) === expand ? 1 : 0;
    // Separable dilation with a (2r+1) window using prefix sums. Pixels outside
    // the canvas count as 0, so contracting never eats in from the canvas edge.
    const pass = (src, len, count, stride, lineStride) => {
      const dst = new Uint8Array(src.length);
      const pre = new Int32Array(len + 1);
      for (let l = 0; l < count; l++) {
        const base = l * lineStride;
        for (let k = 0; k < len; k++) pre[k + 1] = pre[k] + src[base + k * stride];
        for (let k = 0; k < len; k++) {
          dst[base + k * stride] = pre[Math.min(len, k + r + 1)] - pre[Math.max(0, k - r)] > 0 ? 1 : 0;
        }
      }
      return dst;
    };
    cur = pass(cur, w, h, 1, w);
    cur = pass(cur, h, w, w, 1);
    for (let i = 0; i < cur.length; i++) {
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255;
      d[i * 4 + 3] = (cur[i] === 1) === expand ? 255 : 0;
    }
    c.getContext('2d').putImageData(img, 0, 0);
    return c;
  },

  /** Draw marching ants in screen space. */
  drawAnts(ctx, info, zoom, ox, oy, phase) {
    const s = info.segs;
    if (!s.length) return;
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < s.length; i += 4) {
      ctx.moveTo(Math.round(ox + s[i] * zoom) + 0.5, Math.round(oy + s[i + 1] * zoom) + 0.5);
      ctx.lineTo(Math.round(ox + s[i + 2] * zoom) + 0.5, Math.round(oy + s[i + 3] * zoom) + 0.5);
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.strokeStyle = '#000';
    ctx.setLineDash([4, 4]);
    ctx.lineDashOffset = -phase;
    ctx.stroke();
    ctx.restore();
  },
};
