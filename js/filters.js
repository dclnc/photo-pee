'use strict';
/* Pixel adjustments and filters. Each entry: { title, group, params, apply(imageData, values) -> ImageData }.
 * Params with no entries apply immediately; otherwise a dialog with live preview is shown. */

function lutApply(img, lr, lg = lr, lb = lr) {
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = lr[d[i]];
    d[i + 1] = lg[d[i + 1]];
    d[i + 2] = lb[d[i + 2]];
  }
  return img;
}

function makeLut(fn) {
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) lut[i] = fn(i);
  return lut;
}

function copyImageData(img) {
  return new ImageData(new Uint8ClampedArray(img.data), img.width, img.height);
}

function boxesForGauss(sigma, n) {
  const wIdeal = Math.sqrt((12 * sigma * sigma) / n + 1);
  let wl = Math.floor(wIdeal);
  if (wl % 2 === 0) wl--;
  const wu = wl + 2;
  const mIdeal = (12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4);
  const m = Math.round(mIdeal);
  const sizes = [];
  for (let i = 0; i < n; i++) sizes.push(i < m ? wl : wu);
  return sizes;
}

function boxBlurH(src, dst, w, h, r) {
  const inv = 1 / (r + r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let c = 0; c < 4; c++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += src[(row + clamp(k, 0, w - 1)) * 4 + c];
      for (let x = 0; x < w; x++) {
        dst[(row + x) * 4 + c] = acc * inv;
        acc += src[(row + Math.min(x + r + 1, w - 1)) * 4 + c] - src[(row + Math.max(x - r, 0)) * 4 + c];
      }
    }
  }
}

function boxBlurV(src, dst, w, h, r) {
  const inv = 1 / (r + r + 1);
  for (let x = 0; x < w; x++) {
    for (let c = 0; c < 4; c++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += src[(clamp(k, 0, h - 1) * w + x) * 4 + c];
      for (let y = 0; y < h; y++) {
        dst[(y * w + x) * 4 + c] = acc * inv;
        acc += src[(Math.min(y + r + 1, h - 1) * w + x) * 4 + c] - src[(Math.max(y - r, 0) * w + x) * 4 + c];
      }
    }
  }
}

/** One separable pass of a true Gaussian kernel (used for small sigma, where
 * the box approximation degenerates to a no-op). */
function gaussPass(src, dst, w, h, kernel, horizontal) {
  const r = (kernel.length - 1) >> 1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let c0 = 0, c1 = 0, c2 = 0, c3 = 0;
      for (let k = -r; k <= r; k++) {
        const j = (horizontal ? y * w + clamp(x + k, 0, w - 1) : clamp(y + k, 0, h - 1) * w + x) * 4;
        const kv = kernel[k + r];
        c0 += src[j] * kv; c1 += src[j + 1] * kv; c2 += src[j + 2] * kv; c3 += src[j + 3] * kv;
      }
      const i = (y * w + x) * 4;
      dst[i] = c0; dst[i + 1] = c1; dst[i + 2] = c2; dst[i + 3] = c3;
    }
  }
}

function gaussKernel(sigma) {
  const r = Math.max(1, Math.ceil(sigma * 3));
  const k = new Float32Array(r * 2 + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) sum += (k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)));
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  return k;
}

/** Gaussian blur (3 box passes) on premultiplied alpha. Returns a new ImageData. */
function blurImageData(img, sigma) {
  const { width: w, height: h, data: d } = img;
  const out = new ImageData(w, h);
  if (!(sigma >= 0.1)) { out.data.set(d); return out; }
  const n = w * h;
  const a = new Float32Array(n * 4), b = new Float32Array(n * 4);
  for (let i = 0; i < n * 4; i += 4) {
    const al = d[i + 3] / 255;
    a[i] = d[i] * al; a[i + 1] = d[i + 1] * al; a[i + 2] = d[i + 2] * al; a[i + 3] = d[i + 3];
  }
  if (sigma < 1.5) {
    const kernel = gaussKernel(sigma);
    gaussPass(a, b, w, h, kernel, true);
    gaussPass(b, a, w, h, kernel, false);
  } else {
    for (const size of boxesForGauss(sigma, 3)) {
      const r = (size - 1) >> 1;
      if (r < 1) continue;
      boxBlurH(a, b, w, h, r);
      boxBlurV(b, a, w, h, r);
    }
  }
  const o = out.data;
  for (let i = 0; i < n * 4; i += 4) {
    const al = a[i + 3];
    if (al > 0.01) {
      const k = 255 / al;
      o[i] = a[i] * k; o[i + 1] = a[i + 1] * k; o[i + 2] = a[i + 2] * k;
    }
    o[i + 3] = al;
  }
  return out;
}

function convolve3(img, k, offset = 0, divisor = 1) {
  const { width: w, height: h, data: s } = img;
  const out = new ImageData(w, h);
  const o = out.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let r = 0, g = 0, b = 0, ki = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = clamp(y + dy, 0, h - 1);
        for (let dx = -1; dx <= 1; dx++, ki++) {
          let j = (yy * w + clamp(x + dx, 0, w - 1)) * 4;
          // Fully transparent neighbours have no meaningful colour (they read
          // back as black), so treat them as the centre pixel's colour.
          if (s[j + 3] === 0) j = i;
          const kv = k[ki];
          r += s[j] * kv; g += s[j + 1] * kv; b += s[j + 2] * kv;
        }
      }
      o[i] = r / divisor + offset; o[i + 1] = g / divisor + offset; o[i + 2] = b / divisor + offset;
      o[i + 3] = s[i + 3];
    }
  }
  return out;
}

/* Fast in-place HSL helpers (0..1). */
function rgb2hsl(r, g, b, out) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  out[0] = h; out[1] = s; out[2] = l;
}
function hue2rgb(p, q, t) {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}
function hsl2rgb(h, s, l, out) {
  if (s === 0) { out[0] = out[1] = out[2] = l * 255; return; }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  out[0] = hue2rgb(p, q, h + 1 / 3) * 255;
  out[1] = hue2rgb(p, q, h) * 255;
  out[2] = hue2rgb(p, q, h - 1 / 3) * 255;
}

const Filters = {
  /* ----- Adjustments (Image › Adjustments) ----- */
  brightnessContrast: {
    title: 'Brightness / Contrast', group: 'adjust', shortcut: null,
    params: [
      { id: 'brightness', label: 'Brightness', min: -150, max: 150, value: 0 },
      { id: 'contrast', label: 'Contrast', min: -100, max: 100, value: 0 },
    ],
    apply(img, p) {
      const c = p.contrast * 2.55;
      const f = (259 * (c + 255)) / (255 * (259 - c));
      return lutApply(img, makeLut((v) => f * (v - 128) + 128 + p.brightness));
    },
  },
  levels: {
    title: 'Levels', group: 'adjust',
    params: [
      { id: 'inBlack', label: 'Input black', min: 0, max: 253, value: 0 },
      { id: 'gamma', label: 'Gamma', min: 0.1, max: 5, step: 0.01, value: 1 },
      { id: 'inWhite', label: 'Input white', min: 2, max: 255, value: 255 },
      { id: 'outBlack', label: 'Output black', min: 0, max: 255, value: 0 },
      { id: 'outWhite', label: 'Output white', min: 0, max: 255, value: 255 },
    ],
    apply(img, p) {
      const range = Math.max(1, p.inWhite - p.inBlack);
      return lutApply(img, makeLut((v) => {
        let t = clamp((v - p.inBlack) / range, 0, 1);
        t = Math.pow(t, 1 / p.gamma);
        return p.outBlack + t * (p.outWhite - p.outBlack);
      }));
    },
  },
  exposure: {
    title: 'Exposure', group: 'adjust',
    params: [
      { id: 'exposure', label: 'Exposure (EV)', min: -5, max: 5, step: 0.05, value: 0 },
      { id: 'offset', label: 'Offset', min: -0.5, max: 0.5, step: 0.005, value: 0 },
      { id: 'gamma', label: 'Gamma', min: 0.1, max: 3, step: 0.01, value: 1 },
    ],
    apply(img, p) {
      const m = Math.pow(2, p.exposure);
      return lutApply(img, makeLut((v) => {
        const lin = Math.pow(v / 255, 2.2) * m + p.offset;
        return Math.pow(clamp(lin, 0, 1), 1 / (2.2 * p.gamma)) * 255;
      }));
    },
  },
  hueSaturation: {
    title: 'Hue / Saturation', group: 'adjust',
    params: [
      { id: 'hue', label: 'Hue', min: -180, max: 180, value: 0 },
      { id: 'saturation', label: 'Saturation', min: -100, max: 100, value: 0 },
      { id: 'lightness', label: 'Lightness', min: -100, max: 100, value: 0 },
      { id: 'colorize', label: 'Colorize', type: 'check', value: false },
    ],
    apply(img, p) {
      const d = img.data;
      const hs = p.hue / 360, sat = p.saturation / 100, li = p.lightness / 100;
      const hsl = [0, 0, 0], rgb = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        rgb2hsl(d[i], d[i + 1], d[i + 2], hsl);
        let [h, s, l] = hsl;
        if (p.colorize) { h = ((p.hue + 360) % 360) / 360; s = clamp(0.5 + sat / 2, 0, 1); }
        else {
          h = (h + hs + 1) % 1;
          s = sat > 0 ? s + (1 - s) * sat : s * (1 + sat);
        }
        l = li > 0 ? l + (1 - l) * li : l * (1 + li);
        hsl2rgb(h, s, l, rgb);
        d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2];
      }
      return img;
    },
  },
  vibrance: {
    title: 'Vibrance', group: 'adjust',
    params: [{ id: 'amount', label: 'Vibrance', min: -100, max: 100, value: 30 }],
    apply(img, p) {
      const d = img.data, amt = p.amount / 100;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const max = Math.max(r, g, b), min = Math.min(r, g, b), avg = (r + g + b) / 3;
        // Boost muted colours more than already-saturated ones.
        const f = amt > 0 ? amt * (1 - (max - min) / 255) * 1.5 : amt;
        d[i] = avg + (r - avg) * (1 + f); d[i + 1] = avg + (g - avg) * (1 + f); d[i + 2] = avg + (b - avg) * (1 + f);
      }
      return img;
    },
  },
  colorBalance: {
    title: 'Color Balance', group: 'adjust',
    params: [
      { id: 'cr', label: 'Cyan ↔ Red', min: -100, max: 100, value: 0 },
      { id: 'mg', label: 'Magenta ↔ Green', min: -100, max: 100, value: 0 },
      { id: 'yb', label: 'Yellow ↔ Blue', min: -100, max: 100, value: 0 },
    ],
    apply(img, p) {
      const k = 1.0;
      return lutApply(img,
        makeLut((v) => v + p.cr * k * (1 - Math.abs(v - 128) / 160)),
        makeLut((v) => v + p.mg * k * (1 - Math.abs(v - 128) / 160)),
        makeLut((v) => v + p.yb * k * (1 - Math.abs(v - 128) / 160)));
    },
  },
  invert: {
    title: 'Invert', group: 'adjust', params: [],
    apply(img) { return lutApply(img, makeLut((v) => 255 - v)); },
  },
  desaturate: {
    title: 'Desaturate', group: 'adjust', params: [],
    apply(img) {
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        d[i] = d[i + 1] = d[i + 2] = v;
      }
      return img;
    },
  },
  sepia: {
    title: 'Sepia', group: 'adjust', params: [],
    apply(img) {
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        d[i] = r * 0.393 + g * 0.769 + b * 0.189;
        d[i + 1] = r * 0.349 + g * 0.686 + b * 0.168;
        d[i + 2] = r * 0.272 + g * 0.534 + b * 0.131;
      }
      return img;
    },
  },
  threshold: {
    title: 'Threshold', group: 'adjust',
    params: [{ id: 'level', label: 'Level', min: 1, max: 255, value: 128 }],
    apply(img, p) {
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] >= p.level ? 255 : 0;
        d[i] = d[i + 1] = d[i + 2] = v;
      }
      return img;
    },
  },
  posterize: {
    title: 'Posterize', group: 'adjust',
    params: [{ id: 'levels', label: 'Levels', min: 2, max: 32, value: 4 }],
    apply(img, p) {
      const n = p.levels - 1;
      return lutApply(img, makeLut((v) => Math.round((v / 255) * n) * (255 / n)));
    },
  },

  /* ----- Filters (Filter menu) ----- */
  gaussianBlur: {
    title: 'Gaussian Blur', group: 'filter', expand: true,
    params: [{ id: 'radius', label: 'Radius', min: 0.1, max: 100, step: 0.1, value: 4, unit: 'px' }],
    apply(img, p) { return blurImageData(img, p.radius); },
  },
  unsharpMask: {
    title: 'Unsharp Mask', group: 'filter',
    params: [
      { id: 'amount', label: 'Amount', min: 1, max: 500, value: 100, unit: '%' },
      { id: 'radius', label: 'Radius', min: 0.1, max: 50, step: 0.1, value: 1.5, unit: 'px' },
      { id: 'threshold', label: 'Threshold', min: 0, max: 255, value: 0 },
    ],
    apply(img, p) {
      const bl = blurImageData(img, p.radius).data;
      const d = img.data, a = p.amount / 100;
      for (let i = 0; i < d.length; i += 4) {
        for (let c = 0; c < 3; c++) {
          const diff = d[i + c] - bl[i + c];
          if (Math.abs(diff) >= p.threshold) d[i + c] = d[i + c] + diff * a;
        }
      }
      return img;
    },
  },
  sharpen: {
    title: 'Sharpen', group: 'filter', params: [],
    apply(img) { return Filters.unsharpMask.apply(img, { amount: 60, radius: 1, threshold: 0 }); },
  },
  addNoise: {
    title: 'Add Noise', group: 'filter',
    params: [
      { id: 'amount', label: 'Amount', min: 1, max: 100, value: 12, unit: '%' },
      { id: 'mono', label: 'Monochromatic', type: 'check', value: true },
    ],
    apply(img, p) {
      const d = img.data, amt = p.amount * 2.55 * 2;
      for (let i = 0; i < d.length; i += 4) {
        if (p.mono) {
          const n = (Math.random() - 0.5) * amt;
          d[i] += n; d[i + 1] += n; d[i + 2] += n;
        } else {
          d[i] += (Math.random() - 0.5) * amt;
          d[i + 1] += (Math.random() - 0.5) * amt;
          d[i + 2] += (Math.random() - 0.5) * amt;
        }
      }
      return img;
    },
  },
  pixelate: {
    title: 'Pixelate', group: 'filter',
    params: [{ id: 'size', label: 'Cell size', min: 2, max: 200, value: 10, unit: 'px' }],
    apply(img, p) {
      const { width: w, height: h, data: d } = img;
      const s = Math.round(p.size);
      for (let by = 0; by < h; by += s) {
        for (let bx = 0; bx < w; bx += s) {
          let r = 0, g = 0, b = 0, a = 0, n = 0;
          const ey = Math.min(by + s, h), ex = Math.min(bx + s, w);
          for (let y = by; y < ey; y++) for (let x = bx; x < ex; x++) {
            const i = (y * w + x) * 4;
            const al = d[i + 3];
            r += d[i] * al; g += d[i + 1] * al; b += d[i + 2] * al; a += al; n++;
          }
          // Alpha-weighted average so transparent pixels don't darken the cell.
          if (a > 0) { r /= a; g /= a; b /= a; }
          a /= n;
          for (let y = by; y < ey; y++) for (let x = bx; x < ex; x++) {
            const i = (y * w + x) * 4;
            d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a;
          }
        }
      }
      return img;
    },
  },
  vignette: {
    title: 'Vignette', group: 'filter',
    params: [
      { id: 'amount', label: 'Amount', min: 0, max: 100, value: 50, unit: '%' },
      { id: 'size', label: 'Size', min: 0, max: 100, value: 50, unit: '%' },
    ],
    apply(img, p) {
      const { width: w, height: h, data: d } = img;
      const cx = w / 2, cy = h / 2, maxD = Math.hypot(cx, cy);
      const inner = (p.size / 100) * 0.9, amt = p.amount / 100;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const t = Math.hypot(x - cx, y - cy) / maxD;
        let f = clamp((t - inner) / (1 - inner + 1e-6), 0, 1);
        f = f * f * (3 - 2 * f);
        const k = 1 - f * amt;
        const i = (y * w + x) * 4;
        d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
      }
      return img;
    },
  },
  emboss: {
    title: 'Emboss', group: 'filter', params: [],
    apply(img) { return convolve3(img, [-1, -1, 0, -1, 0, 1, 0, 1, 1], 128); },
  },
  findEdges: {
    title: 'Find Edges', group: 'filter', params: [],
    apply(img) {
      const out = convolve3(img, [-1, -1, -1, -1, 8, -1, -1, -1, -1]);
      return lutApply(out, makeLut((v) => 255 - v));
    },
  },
};
