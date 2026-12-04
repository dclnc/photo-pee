'use strict';
/* Small DOM, canvas and color helpers shared by every module.
 * The app uses classic <script> tags (no modules) so that index.html can be
 * opened straight from disk with a double-click. */

const $ = (sel, root = document) => root.querySelector(sel);

/** Create an element: el('div', {class:'x', onclick: fn}, child, 'text', ...) */
function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  const deferred = [];
  if (attrs) {
    for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'style') {
        if (typeof v === 'string') node.style.cssText = v;
        else Object.assign(node.style, v);
      } else if (k === 'html') node.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value' || k === 'checked') deferred.push([k, v]);
      else node.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  for (const [k, v] of deferred) node[k] = v;
  return node;
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
let _uidCounter = 1;
const uid = () => _uidCounter++;

/* ---------- canvas ---------- */

function createCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function cloneCanvas(src) {
  const c = createCanvas(src.width, src.height);
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}

function cropCanvas(src, x, y, w, h) {
  const c = createCanvas(w, h);
  c.getContext('2d').drawImage(src, -x, -y);
  return c;
}

function getImageData(canvas) {
  return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
}

/** Bounding box of non-transparent pixels, or null if the canvas is empty. */
function contentBounds(canvas) {
  const { width: w, height: h } = canvas;
  const d = getImageData(canvas).data;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    let row = y * w * 4 + 3;
    for (let x = 0; x < w; x++, row += 4) {
      if (d[row] !== 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function canvasToBlob(canvas, type = 'image/png', quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image'));
    img.src = src;
  });
}

function imageToCanvas(img) {
  const w = img.naturalWidth || img.width || 512;
  const h = img.naturalHeight || img.height || 512;
  const c = createCanvas(w, h);
  c.getContext('2d').drawImage(img, 0, 0, w, h);
  return c;
}

/* Largest document / image the editor will create or open. */
const MAX_DIM = 16384;
const MAX_AREA = 100e6; // 100 megapixels ≈ 400 MB per full-size canvas
const sizeTooBig = (w, h) => w > MAX_DIM || h > MAX_DIM || w * h > MAX_AREA;
const SIZE_LIMIT_TEXT = `up to ${MAX_DIM} px per side and ${MAX_AREA / 1e6} megapixels in total`;

async function blobToCanvas(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    if (sizeTooBig(w, h)) throw new Error(`image is too large (${w} × ${h}); the limit is ${SIZE_LIMIT_TEXT}`);
    return imageToCanvas(img);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const baseName = (name) => String(name || 'Untitled').replace(/\.[^.]+$/, '');

/* ---------- color ---------- */

function hexToRgb(hex) {
  let h = String(hex).replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16) || 0;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
}

function rgba(hex, a) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/* ---------- keyboard ---------- */

const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** Normalise a keyboard event into a combo string like "ctrl+shift+z". */
function comboFromEvent(e) {
  const parts = [];
  if (e.ctrlKey || e.metaKey) parts.push('ctrl');
  if (e.altKey) parts.push('alt');
  if (e.shiftKey) parts.push('shift');
  let key;
  // Prefer the typed character so shortcuts follow the user's layout (AZERTY,
  // Dvorak…); fall back to the physical key when it isn't a Latin letter
  // (non-Latin layouts, Alt combos on macOS).
  if (e.key && /^[a-z]$/i.test(e.key)) key = e.key.toLowerCase();
  else if (e.code && e.code.startsWith('Key')) key = e.code.slice(3).toLowerCase();
  else if (e.code && e.code.startsWith('Digit')) key = e.code.slice(5);
  else if (e.code === 'NumpadAdd' || e.key === '+') key = '=';
  else if (e.code === 'NumpadSubtract') key = '-';
  else key = (e.key || '').toLowerCase();
  if (key === ' ') key = 'space';
  parts.push(key);
  return parts.join('+');
}

function formatShortcut(combo) {
  if (!combo) return '';
  return combo
    .split('+')
    .map((p) => {
      if (p === 'ctrl') return IS_MAC ? '⌘' : 'Ctrl';
      if (p === 'alt') return IS_MAC ? '⌥' : 'Alt';
      if (p === 'shift') return IS_MAC ? '⇧' : 'Shift';
      if (p === '=') return '+';
      if (p === 'backspace') return IS_MAC ? '⌫' : 'Backspace';
      if (p === 'delete') return 'Del';
      return p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1);
    })
    .join(IS_MAC ? '' : '+');
}
