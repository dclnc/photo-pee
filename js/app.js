'use strict';
/* Application controller: documents, view, input, commands and menus. */

const ZOOM_STEPS = [0.01, 0.02, 0.03, 0.05, 0.0833, 0.125, 0.1667, 0.25, 0.3333, 0.5, 0.6667, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64];

/* Keyboard shortcuts → command names. The first combo listed for a command is the one shown in menus.
 * Browsers reserve some combos (Ctrl+N/T/W), so those commands use Alt+Ctrl variants. */
const SHORTCUTS = {
  'ctrl+alt+n': 'newDocument',
  'ctrl+o': 'open',
  'ctrl+shift+o': 'openAsLayer',
  'ctrl+s': 'saveProject',
  'ctrl+shift+s': 'exportAs',
  'ctrl+alt+shift+s': 'quickExport',
  'ctrl+alt+w': 'closeDocument',
  'ctrl+z': 'undo',
  'ctrl+shift+z': 'redo',
  'ctrl+y': 'redo',
  'ctrl+x': 'cut',
  'ctrl+c': 'copy',
  'ctrl+shift+c': 'copyMerged',
  'delete': 'clear',
  'backspace': 'clear',
  'alt+backspace': 'fillForeground',
  'alt+delete': 'fillForeground',
  'ctrl+backspace': 'fillBackground',
  'ctrl+alt+t': 'freeTransform',
  'ctrl+t': 'freeTransform',
  'ctrl+a': 'selectAll',
  'ctrl+d': 'deselect',
  'ctrl+shift+i': 'invertSelection',
  'ctrl+alt+i': 'imageSize',
  'ctrl+alt+c': 'canvasSize',
  'ctrl+alt+shift+n': 'newLayer',
  'ctrl+j': 'layerViaCopy',
  'ctrl+shift+j': 'layerViaCut',
  'ctrl+e': 'mergeDown',
  'ctrl+shift+e': 'mergeVisible',
  'ctrl+]': 'layerUp',
  'ctrl+[': 'layerDown',
  'ctrl+l': 'levels',
  'ctrl+u': 'hueSaturation',
  'ctrl+i': 'invert',
  'ctrl+shift+u': 'desaturate',
  'ctrl+=': 'zoomIn',
  'ctrl+shift+=': 'zoomIn',
  'ctrl+-': 'zoomOut',
  'ctrl+0': 'fitScreen',
  'ctrl+1': 'actualPixels',
  'x': 'swapColors',
  'd': 'resetColors',
  '[': 'brushSmaller',
  ']': 'brushBigger',
  'f1': 'shortcuts',
};
const DISPLAY_SHORTCUT = {};
for (const [combo, cmd] of Object.entries(SHORTCUTS)) if (!DISPLAY_SHORTCUT[cmd]) DISPLAY_SHORTCUT[cmd] = combo;
const COMMAND_LABELS = {};
const VIEW_COMMANDS = new Set(['zoomIn', 'zoomOut', 'fitScreen', 'actualPixels', 'swapColors', 'resetColors', 'brushSmaller', 'brushBigger', 'shortcuts', 'about']);

const withDoc = (fn) => (...args) => {
  const d = App.doc;
  if (!d) { UI.toast('Open or create an image first.'); return; }
  return fn(d, d.activeLayer, ...args);
};

const Commands = {
  newDocument: () => Dialogs.newDocument(),
  open: () => App.openFileDialog(false),
  openAsLayer: withDoc(() => App.openFileDialog(true)),
  saveProject: withDoc((d) => IO.saveProject(d)),
  exportAs: withDoc(() => Dialogs.exportImage()),
  quickExport: withDoc((d) => IO.exportImage(d, 'png')),
  closeDocument: withDoc((d) => App.closeDoc(d)),

  undo: withDoc((d) => { App.cancelTool(); d.undo(); }),
  redo: withDoc((d) => { App.cancelTool(); d.redo(); }),
  cut: withDoc(() => { if (App.copy(false)) App.clearPixels('Cut'); }),
  copy: withDoc(() => App.copy(false)),
  copyMerged: withDoc(() => App.copy(true)),
  paste: () => App.pasteFromMenu(),
  clear: withDoc(() => App.clearPixels('Clear')),
  fillForeground: withDoc(() => App.fillPixels(App.fg, 'Fill')),
  fillBackground: withDoc(() => App.fillPixels(App.bg, 'Fill')),
  freeTransform: withDoc(() => App.startTransform()),
  flipLayerH: withDoc((d, l) => App.flipLayer(l, 'flipH')),
  flipLayerV: withDoc((d, l) => App.flipLayer(l, 'flipV')),

  selectAll: withDoc((d) => { d.setSelection(Sel.all(d.width, d.height)); d.commit('Select All'); }),
  deselect: withDoc((d) => { if (!d.selection) return; d.setSelection(null); d.commit('Deselect'); }),
  invertSelection: withDoc((d) => { d.setSelection(Sel.invert(d.selection, d.width, d.height)); d.commit('Inverse Selection'); }),
  selectLayerPixels: withDoc((d, l) => { if (!l) return; d.setSelection(Sel.fromAlpha(l, d.width, d.height)); d.commit('Select Layer Pixels'); }),
  featherSelection: withDoc(() => App.modifySelection('feather', 'Feather Selection', 'Feather radius')),
  expandSelection: withDoc(() => App.modifySelection('expand', 'Expand Selection', 'Expand by')),
  contractSelection: withDoc(() => App.modifySelection('contract', 'Contract Selection', 'Contract by')),

  imageSize: withDoc(() => Dialogs.imageSize()),
  canvasSize: withDoc(() => Dialogs.canvasSize()),
  rotateCW: withDoc((d) => App.transformDoc('cw', 'Rotate 90° CW')),
  rotateCCW: withDoc((d) => App.transformDoc('ccw', 'Rotate 90° CCW')),
  rotate180: withDoc((d) => App.transformDoc('180', 'Rotate 180°')),
  flipCanvasH: withDoc((d) => App.transformDoc('flipH', 'Flip Canvas Horizontal')),
  flipCanvasV: withDoc((d) => App.transformDoc('flipV', 'Flip Canvas Vertical')),
  cropToSelection: withDoc((d) => {
    if (!d.selInfo) { UI.toast('Make a selection first.'); return; }
    const b = d.selInfo.bounds;
    d.cropTo(b.x, b.y, b.w, b.h);
    d.commit('Crop');
    App.fitView(true);
  }),
  trim: withDoc((d) => {
    const b = contentBounds(d.composite());
    if (!b) { UI.toast('The image is completely transparent.'); return; }
    if (b.x === 0 && b.y === 0 && b.w === d.width && b.h === d.height) { UI.toast('Nothing to trim.'); return; }
    d.cropTo(b.x, b.y, b.w, b.h);
    d.commit('Trim');
    App.fitView(true);
  }),

  newLayer: withDoc((d) => {
    d.insertLayer(new Layer({ name: d.nextLayerName(), canvas: createCanvas(d.width, d.height) }));
    d.commit('New Layer');
  }),
  duplicateLayer: withDoc((d, l) => {
    if (!l) return;
    d.insertLayer(new Layer({ ...l.snapshot(), id: undefined, name: l.name + ' copy' }));
    d.commit('Duplicate Layer');
  }),
  deleteLayer: withDoc((d, l) => {
    if (!l) return;
    if (d.layers.length === 1) { UI.toast('A document needs at least one layer.'); return; }
    d.layers.splice(d.activeIndex, 1);
    d.activeIndex = Math.max(0, d.activeIndex - 1);
    d.commit('Delete Layer');
  }),
  renameLayer: withDoc((d, l) => {
    if (!l) return;
    const input = el('input', { type: 'text', class: 'wide', value: l.name });
    UI.dialog({
      title: 'Rename Layer', width: 360, content: UI.field('Name', input),
      buttons: [{ label: 'Cancel', cancel: true }, {
        label: 'OK', primary: true,
        onClick: () => { const v = input.value.trim(); if (v && v !== l.name) { l.name = v; d.commit('Rename Layer'); } },
      }],
    });
  }),
  layerViaCopy: withDoc((d, l) => App.layerFromSelection(false)),
  layerViaCut: withDoc((d, l) => App.layerFromSelection(true)),
  layerUp: withDoc((d) => App.moveLayer(1)),
  layerDown: withDoc((d) => App.moveLayer(-1)),
  mergeDown: withDoc((d, l) => {
    const i = d.activeIndex;
    if (!l || i <= 0) { UI.toast('There is no layer below to merge into.'); return; }
    const lower = d.layers[i - 1];
    if (!lower.visible) { UI.toast('The layer below is hidden.'); return; }
    if (lower.type === 'text') lower.rasterize();
    const ctx = lower.coverRect(l.x, l.y, l.x + l.width, l.y + l.height);
    if (lower.opacity < 1) {
      // Bake the lower layer's opacity so the upper layer keeps its own.
      const own = cloneCanvas(lower.canvas);
      ctx.clearRect(0, 0, own.width, own.height);
      ctx.globalAlpha = lower.opacity;
      ctx.drawImage(own, 0, 0);
      lower.opacity = 1;
    }
    if (l.visible) {
      ctx.globalAlpha = l.opacity;
      ctx.globalCompositeOperation = l.blend;
      ctx.drawImage(l.canvas, l.x - lower.x, l.y - lower.y);
    }
    d.layers.splice(i, 1);
    d.activeIndex = i - 1;
    d.commit('Merge Down');
  }),
  mergeVisible: withDoc((d) => {
    const vis = d.layers.filter((l) => l.visible);
    if (vis.length < 2) { UI.toast('Need at least two visible layers.'); return; }
    const top = vis[vis.length - 1];
    const merged = new Layer({ name: top.name, canvas: cloneCanvas(d.composite()) });
    d.layers = d.layers.filter((l) => !l.visible || l === top).map((l) => (l === top ? merged : l));
    d.activeIndex = d.layers.indexOf(merged);
    d.commit('Merge Visible');
  }),
  flatten: withDoc((d) => {
    d.layers = [new Layer({ name: 'Background', canvas: cloneCanvas(d.composite()) })];
    d.activeIndex = 0;
    d.commit('Flatten Image');
  }),
  rasterizeLayer: withDoc((d, l) => {
    if (l?.type !== 'text') return;
    l.rasterize();
    d.commit('Rasterize Text');
  }),

  zoomIn: withDoc(() => App.zoomStep(1)),
  zoomOut: withDoc(() => App.zoomStep(-1)),
  fitScreen: withDoc(() => App.fitView(false)),
  actualPixels: withDoc(() => App.zoomAt(1)),
  swapColors: () => { [App.fg, App.bg] = [App.bg, App.fg]; App.updateColors(); },
  resetColors: () => { App.fg = '#000000'; App.bg = '#ffffff'; App.updateColors(); },
  brushSmaller: () => App.adjustBrushSize(-1),
  brushBigger: () => App.adjustBrushSize(1),
  shortcuts: () => Dialogs.shortcuts(),
  about: () => Dialogs.about(),
};
for (const key of Object.keys(Filters)) Commands[key] = withDoc(() => App.runFilter(key));

/* ---------- menus ---------- */

const NO_DOC_COMMANDS = new Set(['newDocument', 'open', 'paste', 'shortcuts', 'about', 'swapColors', 'resetColors']);
function mi(cmd, label, extra = {}) {
  COMMAND_LABELS[cmd] = label.replace('…', '');
  return {
    label, shortcut: DISPLAY_SHORTCUT[cmd], action: () => App.run(cmd),
    enabled: NO_DOC_COMMANDS.has(cmd) ? null : () => !!App.doc, ...extra,
  };
}
const hasSel = () => !!App.doc?.selection;
const filterItems = (group) => Object.entries(Filters).filter(([, f]) => f.group === group)
  .map(([k, f]) => mi(k, f.title + (f.params.length ? '…' : '')));

function buildMenus() {
  return [
    { label: 'File', items: [
      mi('newDocument', 'New…'), mi('open', 'Open…'), mi('openAsLayer', 'Open as Layer…'), '-',
      mi('saveProject', 'Save Project (.ppee)'), mi('exportAs', 'Export As…'), mi('quickExport', 'Quick Export as PNG'), '-',
      mi('closeDocument', 'Close'),
    ] },
    { label: 'Edit', items: [
      mi('undo', 'Undo', { enabled: () => !!App.doc?.canUndo }), mi('redo', 'Redo', { enabled: () => !!App.doc?.canRedo }), '-',
      mi('cut', 'Cut'), mi('copy', 'Copy'), mi('copyMerged', 'Copy Merged'), mi('paste', 'Paste'), mi('clear', 'Clear'), '-',
      mi('fillForeground', 'Fill with Foreground'), mi('fillBackground', 'Fill with Background'), '-',
      mi('freeTransform', 'Free Transform'),
      { label: 'Transform', enabled: () => !!App.doc, submenu: [mi('flipLayerH', 'Flip Layer Horizontal'), mi('flipLayerV', 'Flip Layer Vertical')] },
    ] },
    { label: 'Image', items: [
      { label: 'Adjustments', enabled: () => !!App.doc, submenu: filterItems('adjust') }, '-',
      mi('imageSize', 'Image Size…'), mi('canvasSize', 'Canvas Size…'), '-',
      mi('rotateCW', 'Rotate 90° Clockwise'), mi('rotateCCW', 'Rotate 90° Counter-clockwise'), mi('rotate180', 'Rotate 180°'),
      mi('flipCanvasH', 'Flip Canvas Horizontal'), mi('flipCanvasV', 'Flip Canvas Vertical'), '-',
      mi('cropToSelection', 'Crop to Selection', { enabled: hasSel }), mi('trim', 'Trim Transparent Pixels'),
    ] },
    { label: 'Layer', items: [
      mi('newLayer', 'New Layer'), mi('duplicateLayer', 'Duplicate Layer'), mi('deleteLayer', 'Delete Layer'), mi('renameLayer', 'Rename Layer…'), '-',
      mi('layerViaCopy', 'New Layer via Copy'), mi('layerViaCut', 'New Layer via Cut'), '-',
      mi('layerUp', 'Bring Forward'), mi('layerDown', 'Send Backward'), '-',
      mi('mergeDown', 'Merge Down'), mi('mergeVisible', 'Merge Visible'), mi('flatten', 'Flatten Image'), '-',
      mi('rasterizeLayer', 'Rasterize Text', { enabled: () => App.doc?.activeLayer?.type === 'text' }),
    ] },
    { label: 'Select', items: [
      mi('selectAll', 'All'), mi('deselect', 'Deselect', { enabled: hasSel }), mi('invertSelection', 'Inverse'),
      mi('selectLayerPixels', 'Layer Pixels'), '-',
      { label: 'Modify', enabled: hasSel, submenu: [mi('featherSelection', 'Feather…'), mi('expandSelection', 'Expand…'), mi('contractSelection', 'Contract…')] },
    ] },
    { label: 'Filter', items: filterItems('filter') },
    { label: 'View', items: [
      mi('zoomIn', 'Zoom In'), mi('zoomOut', 'Zoom Out'), mi('fitScreen', 'Fit the Area'), mi('actualPixels', 'Pixel to Pixel (100%)'),
    ] },
    { label: 'Help', items: [mi('shortcuts', 'Keyboard Shortcuts'), mi('about', 'About PhotoPee')] },
  ];
}

const TOOL_KEYS = {};
for (const id of TOOL_ORDER) {
  const k = Tools[id].hotkey.toLowerCase();
  (TOOL_KEYS[k] = TOOL_KEYS[k] || []).push(id);
}

/** True if two canvases hold (near-)identical pixels; tolerates PNG round-trip rounding. */
function sameCanvasPixels(a, b) {
  if (a.width !== b.width || a.height !== b.height) return false;
  const da = getImageData(a).data, db = getImageData(b).data;
  for (let i = 0; i < da.length; i += 4) {
    if (Math.abs(da[i + 3] - db[i + 3]) > 2) return false;
    if (da[i + 3] > 8 && (Math.abs(da[i] - db[i]) > 3 || Math.abs(da[i + 1] - db[i + 1]) > 3 || Math.abs(da[i + 2] - db[i + 2]) > 3)) return false;
  }
  return true;
}

function isTypingTarget(t) {
  if (!t) return false;
  if (t.tagName === 'TEXTAREA' || t.isContentEditable) return true;
  if (t.tagName === 'SELECT') return true;
  return t.tagName === 'INPUT' && !['range', 'checkbox', 'button', 'radio', 'color'].includes(t.type);
}

/* ================= App ================= */

const App = {
  docs: [],
  doc: null,
  toolId: null,
  tool: null,
  prevToolId: null,
  transform: null,
  fg: '#000000',
  bg: '#ffffff',
  opts: {},
  clipboard: null,
  spaceDown: false,
  panning: null,
  dragging: false,
  hover: null,
  selOffset: null,
  antsPhase: 0,
  dpr: 1,

  init() {
    this.canvas = $('#view');
    this.ctx = this.canvas.getContext('2d');
    this.viewport = $('#viewport');
    for (const id of Object.keys(Tools)) {
      this.opts[id] = {};
      for (const o of Tools[id].options || []) if (o.id) this.opts[id][o.id] = o.value;
    }
    UI.buildMenubar($('#menubar'), buildMenus());
    Panels.init();
    this.buildToolbar();
    this.bindViewport();
    this.bindKeys();
    this.bindDrop();
    this.bindPaste();
    this.bindWelcome();
    new ResizeObserver(() => this.resize()).observe(this.viewport);
    this.resize();
    setInterval(() => {
      if (this.doc?.selInfo) { this.antsPhase = (this.antsPhase + 1) % 8; this.requestRender(); }
    }, 140);
    window.addEventListener('beforeunload', (e) => {
      if (this.docs.some((d) => d.modified)) { e.preventDefault(); e.returnValue = ''; }
    });
    this.setTool('brush');
    this.updateColors();
    this.updateUI();
  },

  /* ---------- documents ---------- */

  addDoc(doc) {
    this.docs.push(doc);
    this.setActiveDoc(doc);
    this.fitView(true);
  },

  setActiveDoc(doc) {
    this.cancelTool();
    this.doc = doc;
    this.hover = null;
    this.updateUI();
    this.requestRender();
  },

  async closeDoc(doc = this.doc) {
    if (!doc) return;
    if (doc.modified && !(await UI.confirm(`"${doc.name}" has unsaved changes. Close it anyway?`, 'Close'))) return;
    const i = this.docs.indexOf(doc);
    if (i < 0) return;
    this.docs.splice(i, 1);
    if (this.doc === doc) this.setActiveDoc(this.docs[Math.min(i, this.docs.length - 1)] || null);
    else this.updateUI();
  },

  onDocChanged(doc) {
    if (doc !== this.doc) return;
    this.updateUI();
    this.requestRender();
  },

  updateUI() {
    this.renderTabs();
    Panels.renderLayers(this.doc);
    Panels.renderHistory(this.doc);
    this.updateStatus();
    $('#welcome').hidden = !!this.doc;
    document.body.classList.toggle('no-doc', !this.doc);
  },

  renderTabs() {
    const host = $('#tabs');
    host.innerHTML = '';
    for (const d of this.docs) {
      const tab = el('div', {
        class: 'tab' + (d === this.doc ? ' active' : ''), title: `${d.name} — ${d.width} × ${d.height}`,
        onmousedown: (e) => {
          if (e.button === 1) { e.preventDefault(); this.closeDoc(d); }
          else if (e.button === 0 && d !== this.doc) this.setActiveDoc(d);
        },
      },
      el('span', { class: 'tab-name' }, d.name + (d.modified ? ' •' : '')),
      el('button', {
        class: 'tab-close', title: 'Close',
        onmousedown: (e) => e.stopPropagation(),
        onclick: (e) => { e.stopPropagation(); this.closeDoc(d); },
      }, icon('close')));
      host.append(tab);
    }
  },

  openFileDialog(asLayers) {
    const input = $('#file-input');
    input.value = '';
    input.onchange = () => IO.handleFiles([...input.files], asLayers);
    input.click();
  },

  /* ---------- tools ---------- */

  buildToolbar() {
    const host = $('#tools');
    for (const id of TOOL_ORDER) {
      const t = Tools[id];
      host.append(el('button', { class: 'tool-btn', 'data-tool': id, title: `${t.name} (${t.hotkey})`, onclick: () => this.setTool(id) }, icon(t.icon)));
    }
    $('#fg-swatch').addEventListener('click', () => this.editColor('fg'));
    $('#bg-swatch').addEventListener('click', () => this.editColor('bg'));
    $('#swap-colors').addEventListener('click', () => this.run('swapColors'));
    $('#reset-colors').addEventListener('click', () => this.run('resetColors'));
  },

  setTool(id) {
    const t = Tools[id];
    if (!t) return;
    if (this.tool && this.tool !== t) {
      if (this.tool.deactivate) this.tool.deactivate(this);
      else this.tool.cancel?.(this);
    }
    // Any drag in progress belonged to the old tool.
    this.dragging = false;
    this.selOffset = null;
    this.toolId = id;
    this.tool = t;
    t.activate?.(this);
    for (const b of document.querySelectorAll('.tool-btn')) b.classList.toggle('active', b.dataset.tool === id);
    this.buildOptions();
    this.updateCursor();
    this.updateStatus();
    this.requestRender();
  },

  buildOptions() {
    UI.buildOptions($('#optionsbar'), this.tool, this.opts[this.toolId]);
  },

  cancelTool() {
    this.tool?.cancel?.(this);
    this.dragging = false;
    this.selOffset = null;
  },

  /** Commit or cancel any modal tool state (free transform) before running a command. */
  finishTransient(cmd) {
    if (this.transform) {
      // End a handle drag without throwing away the whole transform session.
      this.transform.drag = null;
      this.dragging = false;
    } else if (this.dragging) this.cancelTool();
    if (this.transform) {
      if (cmd === 'undo' || cmd === 'redo') this.cancelTransform();
      else this.applyTransform();
    }
  },

  startTransform() {
    const d = this.doc, l = d?.activeLayer;
    if (!l || this.transform) return;
    if (!l.visible) { UI.toast('The active layer is hidden.'); return; }
    const s = TransformSession.create(d);
    if (!s) { UI.toast('Nothing to transform — the layer or selection is empty.'); return; }
    this.transform = s;
    this.prevToolId = this.toolId;
    this.setTool('transform');
  },

  applyTransform(restoreTool = true) {
    const s = this.transform;
    if (!s) return;
    this.transform = null;
    s.commit();
    if (restoreTool) this.setTool(this.prevToolId || 'move');
  },

  cancelTransform() {
    const s = this.transform;
    if (!s) return;
    this.transform = null;
    s.cancel();
    this.setTool(this.prevToolId || 'move');
  },

  adjustBrushSize(dir) {
    const o = this.opts[this.toolId];
    if (!o || o.size == null) return;
    const s = o.size;
    const step = s < 10 ? 1 : s < 50 ? 5 : s < 100 ? 10 : 25;
    const def = this.tool?.options?.find?.((x) => x.id === 'size');
    o.size = clamp(s + dir * step, def?.min ?? 1, def?.max ?? (this.toolId === 'text' ? 400 : 500));
    this.buildOptions();
    this.requestRender();
  },

  editColor(which) {
    const input = $('#color-input');
    input.value = this[which];
    input.oninput = () => { this[which] = input.value; this.updateColors(); };
    input.onchange = input.oninput;
    input.click();
  },

  updateColors() {
    const fg = $('#fg-swatch'), bg = $('#bg-swatch');
    fg.style.background = this.fg;
    bg.style.background = this.bg;
    fg.title = `Foreground colour ${this.fg}`;
    bg.title = `Background colour ${this.bg}`;
  },

  /* ---------- view ---------- */

  resize() {
    this.dpr = window.devicePixelRatio || 1;
    const w = this.viewport.clientWidth, h = this.viewport.clientHeight;
    this.canvas.width = Math.max(1, Math.round(w * this.dpr));
    this.canvas.height = Math.max(1, Math.round(h * this.dpr));
    this._checker = null;
    this.render();
  },

  fitView(initial = false) {
    const d = this.doc;
    if (!d) return;
    const vw = this.viewport.clientWidth, vh = this.viewport.clientHeight;
    let z = Math.min((vw - 48) / d.width, (vh - 48) / d.height);
    if (initial) z = Math.min(z, 1);
    z = clamp(z, 0.01, 64);
    d.view.zoom = z;
    d.view.x = Math.round((vw - d.width * z) / 2);
    d.view.y = Math.round((vh - d.height * z) / 2);
    this.updateStatus();
    this.requestRender();
  },

  zoomAt(z, sx, sy) {
    const d = this.doc;
    if (!d) return;
    const v = d.view;
    z = clamp(z, 0.01, 64);
    if (sx == null) { sx = this.viewport.clientWidth / 2; sy = this.viewport.clientHeight / 2; }
    const dx = (sx - v.x) / v.zoom, dy = (sy - v.y) / v.zoom;
    v.zoom = z;
    v.x = Math.round(sx - dx * z);
    v.y = Math.round(sy - dy * z);
    this.updateStatus();
    this.requestRender();
  },

  zoomStep(dir, sx, sy) {
    const z = this.doc?.view.zoom;
    if (!z) return;
    const next = dir > 0 ? ZOOM_STEPS.find((s) => s > z * 1.001) : [...ZOOM_STEPS].reverse().find((s) => s < z / 1.001);
    if (next) this.zoomAt(next, sx, sy);
  },

  toScreen(x, y) {
    const v = this.doc.view;
    return { x: v.x + x * v.zoom, y: v.y + y * v.zoom };
  },

  toDoc(sx, sy) {
    const v = this.doc.view;
    return { x: (sx - v.x) / v.zoom, y: (sy - v.y) / v.zoom };
  },

  checker() {
    if (!this._checker) {
      const c = createCanvas(16, 16);
      const g = c.getContext('2d');
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, 16, 16);
      g.fillStyle = '#cfcfcf';
      g.fillRect(0, 0, 8, 8);
      g.fillRect(8, 8, 8, 8);
      this._checker = this.ctx.createPattern(c, 'repeat');
    }
    return this._checker;
  },

  requestRender() {
    if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this.render(); });
  },

  render() {
    const ctx = this.ctx, c = this.canvas, dpr = this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#1e1f22';
    ctx.fillRect(0, 0, c.width, c.height);
    const d = this.doc;
    if (!d) return;
    const v = d.view;
    const comp = d.composite();
    const w = d.width * v.zoom, h = d.height * v.zoom;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#fff';
    ctx.fillRect(v.x, v.y, w, h);
    ctx.restore();
    ctx.fillStyle = this.checker();
    ctx.fillRect(v.x, v.y, w, h);

    ctx.save();
    ctx.imageSmoothingEnabled = v.zoom < 2;
    ctx.imageSmoothingQuality = 'high';
    ctx.setTransform(dpr * v.zoom, 0, 0, dpr * v.zoom, dpr * v.x, dpr * v.y);
    ctx.drawImage(comp, 0, 0);
    ctx.restore();

    if (v.zoom >= 12) this.drawPixelGrid(ctx, d);

    if (d.selInfo) {
      const o = this.selOffset || { x: 0, y: 0 };
      Sel.drawAnts(ctx, d.selInfo, v.zoom, v.x + o.x * v.zoom, v.y + o.y * v.zoom, this.antsPhase);
    }
    this.tool?.overlay?.(ctx, this);

    if (this.tool?.brushCursor && this.hover && !this.panning && !this.spaceDown) {
      const r = (this.opts[this.toolId].size / 2) * v.zoom;
      if (r > 3) {
        const s = this.toScreen(this.hover.x, this.hover.y);
        ctx.save();
        ctx.beginPath();
        ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 0.75;
        ctx.stroke();
        ctx.restore();
      }
    }
  },

  drawPixelGrid(ctx, d) {
    const v = d.view;
    const vw = this.viewport.clientWidth, vh = this.viewport.clientHeight;
    const x0 = Math.max(0, Math.floor(-v.x / v.zoom)), y0 = Math.max(0, Math.floor(-v.y / v.zoom));
    const x1 = Math.min(d.width, Math.ceil((vw - v.x) / v.zoom)), y1 = Math.min(d.height, Math.ceil((vh - v.y) / v.zoom));
    ctx.save();
    ctx.beginPath();
    for (let x = x0; x <= x1; x++) {
      const sx = Math.round(v.x + x * v.zoom) + 0.5;
      ctx.moveTo(sx, v.y + y0 * v.zoom); ctx.lineTo(sx, v.y + y1 * v.zoom);
    }
    for (let y = y0; y <= y1; y++) {
      const sy = Math.round(v.y + y * v.zoom) + 0.5;
      ctx.moveTo(v.x + x0 * v.zoom, sy); ctx.lineTo(v.x + x1 * v.zoom, sy);
    }
    ctx.strokeStyle = 'rgba(128,128,128,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  },

  /* ---------- status bar ---------- */

  updateStatus(p) {
    const d = this.doc;
    $('#status-hint').textContent = this.tool?.hint || '';
    $('#status-size').textContent = d ? `${d.width} × ${d.height} px` : '';
    $('#status-zoom').textContent = d ? `${Math.round(d.view.zoom * 1000) / 10}%` : '';
    if (p) $('#status-pos').textContent = `X: ${Math.floor(p.x)}  Y: ${Math.floor(p.y)}`;
    else if (!d) $('#status-pos').textContent = '';
  },

  setInfo(text) { $('#status-info').textContent = text || ''; },

  setCursor(c) { this.canvas.style.cursor = c; },

  updateCursor() {
    if (this.panning) this.setCursor('grabbing');
    else if (this.spaceDown) this.setCursor('grab');
    else this.setCursor(this.tool?.cursor || 'default');
  },

  /* ---------- input ---------- */

  eventPoint(e) {
    const r = this.canvas.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const p = this.toDoc(sx, sy);
    p.sx = sx;
    p.sy = sy;
    p.pressure = e.pointerType === 'pen' ? (e.pressure || 0.5) : 1;
    return p;
  },

  bindViewport() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    c.addEventListener('pointermove', (e) => this.onPointerMove(e));
    c.addEventListener('pointerup', (e) => this.onPointerUp(e));
    c.addEventListener('pointercancel', (e) => this.onPointerUp(e));
    c.addEventListener('pointerleave', () => { if (!this.dragging) { this.hover = null; this.requestRender(); } });
    c.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
  },

  onPointerDown(e) {
    if (!this.doc) return;
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    const p = this.eventPoint(e);
    this.canvas.setPointerCapture(e.pointerId);
    const v = this.doc.view;
    if (e.button === 1 || (e.button === 0 && (this.spaceDown || this.toolId === 'hand'))) {
      e.preventDefault();
      this.panning = { sx: p.sx, sy: p.sy, vx: v.x, vy: v.y };
      this.updateCursor();
      return;
    }
    if (e.button !== 0) return;
    this.dragging = true;
    this.tool?.down?.(p, e, this);
    this.requestRender();
  },

  onPointerMove(e) {
    if (!this.doc) return;
    const p = this.eventPoint(e);
    if (this.panning) {
      const v = this.doc.view;
      v.x = this.panning.vx + p.sx - this.panning.sx;
      v.y = this.panning.vy + p.sy - this.panning.sy;
      this.requestRender();
      return;
    }
    this.hover = p;
    this.updateStatus(p);
    if (this.dragging) {
      const evs = this.tool?.coalesce && e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      if (evs.length > 1) for (const ce of evs) this.tool.move?.(this.eventPoint(ce), ce, this);
      else this.tool?.move?.(p, e, this);
    } else {
      this.tool?.hover?.(p, e, this);
    }
    this.requestRender();
  },

  onPointerUp(e) {
    if (this.panning) {
      this.panning = null;
      this.updateCursor();
      return;
    }
    if (!this.dragging || !this.doc) return;
    this.dragging = false;
    this.tool?.up?.(this.eventPoint(e), e, this);
    this.setInfo('');
    this.requestRender();
  },

  onWheel(e) {
    e.preventDefault();
    if (!this.doc) return;
    const p = this.eventPoint(e);
    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
    const dx = e.deltaX * unit, dy = e.deltaY * unit;
    const v = this.doc.view;
    if (e.shiftKey && !e.ctrlKey) {
      v.x -= dy || dx;
      this.requestRender();
    } else if (Math.abs(dx) > Math.abs(dy) && !e.ctrlKey) {
      v.x -= dx;
      this.requestRender();
    } else {
      this.zoomAt(v.zoom * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0018)), p.sx, p.sy);
    }
  },

  bindKeys() {
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space' && this.spaceDown) {
        this.spaceDown = false;
        this.updateCursor();
        this.requestRender();
      }
    });
    window.addEventListener('blur', () => { this.spaceDown = false; this.updateCursor(); });
  },

  onKeyDown(e) {
    if (UI.dialogs.length) {
      UI.dialogs[UI.dialogs.length - 1].onKey(e);
      return;
    }
    if (UI.openDropdowns.length && e.key === 'Escape') { UI.closeMenus(); return; }
    if (isTypingTarget(e.target)) return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat && !this.spaceDown) { this.spaceDown = true; this.updateCursor(); this.requestRender(); }
      return;
    }
    if (this.tool?.key && this.doc && this.tool.key(e, this)) { e.preventDefault(); return; }
    const combo = comboFromEvent(e);
    const cmd = SHORTCUTS[combo];
    if (cmd) {
      e.preventDefault();
      this.run(cmd);
      return;
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && TOOL_KEYS[combo]) {
      e.preventDefault();
      const group = TOOL_KEYS[combo];
      const i = group.indexOf(this.toolId);
      this.setTool(group[(i + 1) % group.length]);
    }
  },

  run(name) {
    const fn = Commands[name];
    if (!fn) return;
    if (!VIEW_COMMANDS.has(name)) this.finishTransient(name);
    try {
      const r = fn();
      if (r && typeof r.catch === 'function') r.catch((err) => this.reportError(err));
    } catch (err) {
      this.reportError(err);
    }
  },

  reportError(err) {
    if (err?.name === 'AbortError') return;
    console.error(err);
    UI.toast('Something went wrong: ' + (err?.message || err));
  },

  bindDrop() {
    const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
    window.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      document.body.classList.add('drop-target');
    });
    window.addEventListener('dragleave', (e) => {
      if (!e.relatedTarget) document.body.classList.remove('drop-target');
    });
    window.addEventListener('drop', (e) => {
      document.body.classList.remove('drop-target');
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (UI.dialogs.length) return; // a modal dialog holds uncommitted state
      // Dropping on the canvas adds layers; dropping on the tab bar (or with no document) opens new documents.
      const asLayers = !!this.doc && !!e.target.closest?.('#viewport');
      IO.handleFiles([...e.dataTransfer.files], asLayers);
    });
  },

  bindPaste() {
    document.addEventListener('paste', (e) => {
      if (UI.dialogs.length || isTypingTarget(e.target)) return;
      const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
      if (item) {
        e.preventDefault();
        this.pasteBlob(item.getAsFile()).catch((err) => this.reportError(err));
      } else if (this.clipboard) {
        e.preventDefault();
        this.pasteInternal();
      }
    });
  },

  bindWelcome() {
    $('#welcome-new').addEventListener('click', () => this.run('newDocument'));
    $('#welcome-open').addEventListener('click', () => this.run('open'));
    $('#welcome-sample').addEventListener('click', () => this.addDoc(makeSampleDoc()));
  },

  /* ---------- pixel helpers ---------- */

  sampleData(sampleAll) {
    const d = this.doc;
    return getImageData(sampleAll ? d.composite() : d.layerDocCanvas(d.activeLayer));
  },

  pickColor(p, sampleAll) {
    const d = this.doc;
    const x = Math.floor(p.x), y = Math.floor(p.y);
    if (x < 0 || y < 0 || x >= d.width || y >= d.height) return null;
    let px;
    if (sampleAll) px = d.composite().getContext('2d').getImageData(x, y, 1, 1).data;
    else {
      const l = d.activeLayer;
      if (!l || !l.containsPoint(x, y)) return null;
      px = l.canvas.getContext('2d').getImageData(x - l.x, y - l.y, 1, 1).data;
    }
    if (px[3] === 0) return null;
    return rgbToHex(px[0], px[1], px[2]);
  },

  copy(merged) {
    const d = this.doc, l = d.activeLayer;
    if (!merged && !l) return false;
    const src = merged ? d.composite() : d.layerDocCanvas(l);
    const b = d.selInfo ? d.selInfo.bounds : { x: 0, y: 0, w: d.width, h: d.height };
    const c = createCanvas(b.w, b.h);
    const ctx = c.getContext('2d');
    ctx.drawImage(src, -b.x, -b.y);
    if (d.selection) {
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(d.selection, -b.x, -b.y);
    }
    this.clipboard = { canvas: c, x: b.x, y: b.y };
    // Also put it on the system clipboard so other apps can paste it.
    try {
      if (navigator.clipboard?.write && window.ClipboardItem) {
        navigator.clipboard.write([new ClipboardItem({ 'image/png': canvasToBlob(c) })]).catch(() => {});
      }
    } catch { /* not supported – internal clipboard still works */ }
    UI.toast(merged ? 'Copied merged image' : 'Copied');
    return true;
  },

  async pasteBlob(blob) {
    const c = await blobToCanvas(blob);
    const clip = this.clipboard;
    // If it's what we copied ourselves, paste it back in place.
    if (clip && sameCanvasPixels(clip.canvas, c)) this.pasteInternal();
    else this.pasteCanvas(c, null);
  },

  pasteInternal() {
    const clip = this.clipboard;
    if (clip) this.pasteCanvas(cloneCanvas(clip.canvas), clip);
  },

  pasteCanvas(c, pos) {
    this.finishTransient('paste');
    if (!this.doc) { this.addDoc(Doc.fromCanvas(c, 'Pasted image')); return; }
    const d = this.doc;
    let x, y;
    if (pos && pos.x < d.width && pos.y < d.height && pos.x + c.width > 0 && pos.y + c.height > 0) { x = pos.x; y = pos.y; }
    else { x = Math.round((d.width - c.width) / 2); y = Math.round((d.height - c.height) / 2); }
    d.insertLayer(new Layer({ name: d.nextLayerName(), canvas: c, x, y }));
    d.commit('Paste');
  },

  async pasteFromMenu() {
    try {
      if (navigator.clipboard?.read) {
        for (const item of await navigator.clipboard.read()) {
          const type = item.types.find((t) => t.startsWith('image/'));
          if (type) return this.pasteBlob(await item.getType(type));
        }
      }
    } catch { /* permission denied or unsupported */ }
    if (this.clipboard) this.pasteInternal();
    else UI.toast('Nothing to paste. Copy an image first, or press Ctrl+V.');
  },

  clearPixels(label) {
    const d = this.doc, l = d.activeLayer;
    if (!l) return;
    if (l.type === 'text') l.rasterize();
    const ctx = l.mutable();
    if (d.selection) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(d.selection, -l.x, -l.y);
    } else {
      ctx.clearRect(0, 0, l.width, l.height);
    }
    d.commit(label);
  },

  fillPixels(color, label) {
    const d = this.doc, l = d.activeLayer;
    if (!l) return;
    const c = createCanvas(d.width, d.height);
    const cc = c.getContext('2d');
    cc.fillStyle = color;
    cc.fillRect(0, 0, d.width, d.height);
    if (d.selection) {
      cc.globalCompositeOperation = 'destination-in';
      cc.drawImage(d.selection, 0, 0);
    }
    const ctx = l.prepareForPaint(d);
    ctx.drawImage(c, -l.x, -l.y);
    d.commit(label);
  },

  flipLayer(l, kind) {
    if (!l) return;
    if (l.type === 'text') l.rasterize();
    l.canvas = Doc.transformCanvas(l.canvas, kind);
    this.doc.commit(kind === 'flipH' ? 'Flip Layer Horizontal' : 'Flip Layer Vertical');
  },

  transformDoc(kind, label) {
    this.doc.transformAll(kind);
    this.doc.commit(label);
    this.fitView(true);
  },

  moveLayer(dir) {
    const d = this.doc, i = d.activeIndex, j = i + dir;
    if (j < 0 || j >= d.layers.length) return;
    [d.layers[i], d.layers[j]] = [d.layers[j], d.layers[i]];
    d.activeIndex = j;
    d.commit(dir > 0 ? 'Bring Forward' : 'Send Backward');
  },

  layerFromSelection(cut) {
    const d = this.doc, l = d.activeLayer;
    if (!l) return;
    if (!d.selection) {
      if (!cut) Commands.duplicateLayer();
      else UI.toast('Make a selection first.');
      return;
    }
    const c = d.layerDocCanvas(l);
    const cc = c.getContext('2d');
    cc.globalCompositeOperation = 'destination-in';
    cc.drawImage(d.selection, 0, 0);
    if (cut) {
      if (l.type === 'text') l.rasterize();
      const ctx = l.mutable();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(d.selection, -l.x, -l.y);
    }
    d.insertLayer(new Layer({ name: d.nextLayerName(), canvas: c, opacity: l.opacity, blend: l.blend }));
    d.commit(cut ? 'Layer via Cut' : 'Layer via Copy');
  },

  async modifySelection(kind, label, prompt) {
    const d = this.doc;
    if (!d.selection) { UI.toast('Make a selection first.'); return; }
    const r = await UI.promptNumber({ title: label, label: prompt, value: 5, min: 1, max: 200 });
    if (r == null || this.doc !== d) return;
    const next = Sel.modify(d.selection, kind, r);
    if (Sel.analyze(next).empty) { UI.toast('That would leave nothing selected.'); return; }
    d.setSelection(next);
    d.commit(label);
  },

  runFilter(key) {
    const d = this.doc, l = d.activeLayer, def = Filters[key];
    if (!l) return;
    if (!l.visible) { UI.toast('The active layer is hidden.'); return; }
    // Filters that spread pixels (blur) work on a copy grown to cover the
    // document, so a small layer can bleed past its own edges.
    let src = l.canvas, sx = l.x, sy = l.y;
    if (def.expand) {
      const x0 = Math.min(l.x, 0), y0 = Math.min(l.y, 0);
      const x1 = Math.max(l.x + l.width, d.width), y1 = Math.max(l.y + l.height, d.height);
      if (x1 - x0 !== l.width || y1 - y0 !== l.height) {
        src = createCanvas(x1 - x0, y1 - y0);
        src.getContext('2d').drawImage(l.canvas, l.x - x0, l.y - y0);
        sx = x0;
        sy = y0;
      }
    }
    const compute = (values) => {
      const img = src.getContext('2d').getImageData(0, 0, src.width, src.height);
      const out = def.apply(img, values);
      const c = createCanvas(src.width, src.height);
      const cc = c.getContext('2d');
      cc.putImageData(out, 0, 0);
      if (d.selection) {
        const mask = Sel.forLayer(d.selection, { width: src.width, height: src.height, x: sx, y: sy });
        cc.globalCompositeOperation = 'destination-in';
        cc.drawImage(mask, 0, 0);
        const orig = cloneCanvas(src);
        const oc = orig.getContext('2d');
        oc.globalCompositeOperation = 'destination-out';
        oc.drawImage(mask, 0, 0);
        // The two halves are complementary, so add them; any "over" operator
        // would leave soft selection edges partly transparent.
        cc.globalCompositeOperation = 'lighter';
        cc.drawImage(orig, 0, 0);
      }
      return c;
    };
    const commit = (c) => {
      l._render = null;
      if (l.type === 'text') l.rasterize();
      l.canvas = c;
      l.x = sx;
      l.y = sy;
      d.commit(def.title);
    };
    if (!def.params.length) { commit(compute({})); return; }
    let last = null;
    Dialogs.filter(key, def, {
      preview: (values) => {
        if (!values) l._render = null;
        else {
          const c = compute(values);
          last = { c, key: JSON.stringify(values) };
          l._render = (ctx) => ctx.drawImage(c, sx, sy);
        }
        d.invalidate();
        this.requestRender();
      },
      apply: (values) => commit(last && last.key === JSON.stringify(values) ? last.c : compute(values)),
      cancel: () => { l._render = null; d.invalidate(); this.requestRender(); },
    });
  },
};

/** A procedurally generated sample image so there's something to play with. */
function makeSampleDoc() {
  const W = 1280, H = 800;
  const d = new Doc(W, H, 'Sample');
  const sky = createCanvas(W, H);
  let ctx = sky.getContext('2d');
  let g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#1d2b64');
  g.addColorStop(0.55, '#f8a46b');
  g.addColorStop(1, '#f7d794');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff6d5';
  ctx.shadowColor = '#ffd27a';
  ctx.shadowBlur = 80;
  ctx.beginPath();
  ctx.arc(W * 0.68, H * 0.52, 90, 0, Math.PI * 2);
  ctx.fill();
  d.layers.push(new Layer({ name: 'Sky', canvas: sky }));

  const hills = createCanvas(W, H);
  ctx = hills.getContext('2d');
  const layersSpec = [['#3b3355', 0.62, 70], ['#2a2540', 0.72, 55], ['#16132a', 0.84, 40]];
  for (const [col, base, amp] of layersSpec) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) {
      ctx.lineTo(x, H * base - Math.sin(x / 170 + base * 9) * amp - Math.sin(x / 61 + base * 3) * amp * 0.3);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  }
  d.layers.push(new Layer({ name: 'Hills', canvas: hills }));

  const title = new Layer({
    name: 'PhotoPee', type: 'text', x: 60, y: 60,
    text: { text: 'PhotoPee', font: 'Georgia', size: 96, color: '#ffffff', bold: true, italic: false, align: 'left' },
  });
  title.renderText();
  d.layers.push(title);
  d.activeIndex = 1;
  d.commit('Open', true);
  return d;
}

window.addEventListener('DOMContentLoaded', () => App.init());
