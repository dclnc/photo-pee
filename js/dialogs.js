'use strict';
/* Application dialogs. */

function numInput(value, min = 1, max = MAX_DIM) {
  return el('input', { type: 'number', class: 'num wide', min, max, step: 1, value });
}

/** Read a width/height pair; returns null (after a toast) if either is invalid. */
function readSize(w, h) {
  const W = Math.round(Number(w.value)), H = Math.round(Number(h.value));
  if (w.value.trim() === '' || h.value.trim() === '' || !(W >= 1 && W <= MAX_DIM && H >= 1 && H <= MAX_DIM)) {
    UI.toast(`Width and height must be between 1 and ${MAX_DIM} px`);
    return null;
  }
  if (sizeTooBig(W, H)) {
    UI.toast(`That is too large: documents can be ${SIZE_LIMIT_TEXT}`);
    return null;
  }
  return [W, H];
}

const Dialogs = {
  newDocument() {
    const presets = [
      ['custom', 'Custom'],
      ['1920x1080', '1920 × 1080  (Full HD)'],
      ['1280x720', '1280 × 720  (HD)'],
      ['3840x2160', '3840 × 2160  (4K)'],
      ['1080x1080', '1080 × 1080  (Square post)'],
      ['1080x1920', '1080 × 1920  (Story)'],
      ['1200x630', '1200 × 630  (Social banner)'],
      ['800x600', '800 × 600'],
      ['512x512', '512 × 512  (Icon)'],
      ['2480x3508', 'A4 @ 300 DPI'],
      ['2550x3300', 'US Letter @ 300 DPI'],
    ];
    const name = el('input', { type: 'text', class: 'wide', value: 'Untitled' });
    const w = numInput(1280), h = numInput(720);
    const preset = UI.select({
      options: presets, value: '1280x720',
      onChange: (v) => {
        if (v === 'custom') return;
        const [pw, ph] = v.split('x');
        w.value = pw;
        h.value = ph;
      },
    });
    const markCustom = () => { preset.value = presets.find(([v]) => v === `${w.value}x${h.value}`)?.[0] || 'custom'; };
    w.addEventListener('input', markCustom);
    h.addEventListener('input', markCustom);
    const bg = UI.select({
      options: [['white', 'White'], ['transparent', 'Transparent'], ['fg', 'Foreground colour'], ['bg', 'Background colour']],
      value: 'white',
    });
    UI.dialog({
      title: 'New Project', width: 420,
      content: [
        UI.field('Name', name),
        UI.field('Preset', preset),
        UI.field('Width', w, el('span', { class: 'unit' }, 'px')),
        UI.field('Height', h, el('span', { class: 'unit' }, 'px')),
        UI.field('Background', bg),
      ],
      buttons: [
        { label: 'Cancel', cancel: true },
        {
          label: 'Create', primary: true,
          onClick: () => {
            const size = readSize(w, h);
            if (!size) return false;
            const [W, H] = size;
            const fill = { white: '#ffffff', transparent: null, fg: App.fg, bg: App.bg }[bg.value];
            App.addDoc(Doc.create(W, H, name.value.trim() || 'Untitled', fill));
          },
        },
      ],
    });
  },

  imageSize() {
    const d = App.doc;
    if (!d) return;
    const w = numInput(d.width), h = numInput(d.height);
    const pct = el('input', { type: 'number', class: 'num wide', min: 1, max: 10000, step: 1, value: 100 });
    const keep = UI.checkbox({ label: 'Constrain proportions', checked: true });
    const ratio = d.width / d.height;
    w.addEventListener('input', () => {
      if (keep.input.checked) h.value = Math.max(1, Math.round(+w.value / ratio));
      pct.value = Math.round((+w.value / d.width) * 100);
    });
    h.addEventListener('input', () => { if (keep.input.checked) w.value = Math.max(1, Math.round(+h.value * ratio)); });
    pct.addEventListener('input', () => {
      w.value = Math.max(1, Math.round((d.width * +pct.value) / 100));
      h.value = Math.max(1, Math.round((d.height * +pct.value) / 100));
    });
    UI.dialog({
      title: 'Image Size', width: 400,
      content: [
        el('p', { class: 'dialog-text muted' }, `Current: ${d.width} × ${d.height} px`),
        UI.field('Width', w, el('span', { class: 'unit' }, 'px')),
        UI.field('Height', h, el('span', { class: 'unit' }, 'px')),
        UI.field('Scale', pct, el('span', { class: 'unit' }, '%')),
        keep,
      ],
      buttons: [
        { label: 'Cancel', cancel: true },
        {
          label: 'OK', primary: true,
          onClick: () => {
            const size = readSize(w, h);
            if (!size) return false;
            const [W, H] = size;
            if (W === d.width && H === d.height) return;
            d.scaleTo(W, H);
            d.commit('Image Size');
            App.fitView(true);
          },
        },
      ],
    });
  },

  canvasSize() {
    const d = App.doc;
    if (!d) return;
    const w = numInput(d.width), h = numInput(d.height);
    let anchor = [1, 1];
    const grid = el('div', { class: 'anchor-grid' });
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const b = el('button', { class: r === 1 && c === 1 ? 'on' : '' });
      b.addEventListener('click', () => {
        anchor = [c, r];
        for (const x of grid.children) x.classList.toggle('on', x === b);
      });
      grid.append(b);
    }
    UI.dialog({
      title: 'Canvas Size', width: 400,
      content: [
        el('p', { class: 'dialog-text muted' }, `Current: ${d.width} × ${d.height} px`),
        UI.field('Width', w, el('span', { class: 'unit' }, 'px')),
        UI.field('Height', h, el('span', { class: 'unit' }, 'px')),
        UI.field('Anchor', grid),
      ],
      buttons: [
        { label: 'Cancel', cancel: true },
        {
          label: 'OK', primary: true,
          onClick: () => {
            const size = readSize(w, h);
            if (!size) return false;
            const [W, H] = size;
            if (W === d.width && H === d.height) return;
            const ox = Math.round(((W - d.width) * anchor[0]) / 2), oy = Math.round(((H - d.height) * anchor[1]) / 2);
            d.resizeCanvas(W, H, ox, oy);
            d.commit('Canvas Size');
            App.fitView(true);
          },
        },
      ],
    });
  },

  exportImage() {
    const d = App.doc;
    if (!d) return;
    const name = el('input', { type: 'text', class: 'wide', value: d.name });
    const fmt = UI.select({ options: [['png', 'PNG (lossless, transparency)'], ['jpg', 'JPG (small, no transparency)'], ['webp', 'WebP']], value: 'png' });
    const q = UI.range({ label: 'Quality', min: 1, max: 100, value: 90, unit: '%' });
    const sync = () => { q.el.style.display = fmt.value === 'png' ? 'none' : ''; };
    fmt.addEventListener('change', sync);
    sync();
    UI.dialog({
      title: 'Export As', width: 440,
      content: [UI.field('File name', name), UI.field('Format', fmt), q.el,
        el('p', { class: 'dialog-text muted' }, `${d.width} × ${d.height} px, all visible layers merged.`)],
      buttons: [
        { label: 'Cancel', cancel: true },
        {
          label: 'Export', primary: true,
          onClick: () => {
            IO.exportImage(d, fmt.value, q.value / 100, name.value.trim() || d.name).catch((err) => {
              if (err.name !== 'AbortError') UI.toast('Export failed: ' + err.message);
            });
          },
        },
      ],
    });
  },

  /** Create (layer = null) or edit a text layer. */
  text(layer, p) {
    const d = App.doc;
    const isNew = !layer;
    const o = App.opts.text;
    const prevActive = d.activeIndex;
    if (isNew) {
      const size = o.size;
      layer = new Layer({
        name: 'Text', type: 'text',
        x: Math.round(p.x - Math.ceil(size * 0.3)), y: Math.round(p.y - Math.ceil(size * 0.3) - size * 0.6),
        text: { text: '', font: o.font, size, color: App.fg, bold: o.bold, italic: o.italic, align: 'left' },
      });
      layer.renderText();
      d.insertLayer(layer);
    } else {
      d.activeIndex = d.layers.indexOf(layer);
    }
    const original = { ...layer.text };
    const t = layer.text;
    const update = () => { layer.renderText(); d.invalidate(); App.requestRender(); };

    const area = el('textarea', { class: 'text-input', rows: 4, placeholder: 'Type your text…' }, t.text);
    area.addEventListener('input', () => { t.text = area.value; update(); });
    const font = UI.select({ options: FONTS.map((f) => [f, f]), value: t.font, onChange: (v) => { t.font = v; update(); } });
    const size = UI.range({ label: 'Size', min: 4, max: 600, value: t.size, unit: 'px', onInput: (v) => { t.size = v; update(); } });
    const color = el('input', { type: 'color', value: t.color });
    color.addEventListener('input', () => { t.color = color.value; update(); });
    const bold = UI.checkbox({ label: 'Bold', checked: t.bold, onChange: (v) => { t.bold = v; update(); } });
    const italic = UI.checkbox({ label: 'Italic', checked: t.italic, onChange: (v) => { t.italic = v; update(); } });
    const align = UI.select({ options: [['left', 'Left'], ['center', 'Center'], ['right', 'Right']], value: t.align, onChange: (v) => { t.align = v; update(); } });
    App.updateUI();
    update();

    UI.dialog({
      title: isNew ? 'Add Text' : 'Edit Text', width: 460,
      content: [area, UI.field('Font', font), size.el, UI.field('Colour', color, bold, italic), UI.field('Align', align),
        el('p', { class: 'dialog-text muted' }, 'Tip: move the text afterwards with the Move tool (V).')],
      buttons: [
        {
          label: 'Cancel', cancel: true,
          onClick: () => {
            if (isNew) d.layers.splice(d.layers.indexOf(layer), 1);
            else { layer.text = original; layer.renderText(); }
            d.activeIndex = clamp(prevActive, 0, d.layers.length - 1);
            d.invalidate();
            App.updateUI();
            App.requestRender();
          },
        },
        {
          label: 'OK', primary: true,
          onClick: () => {
            if (!t.text.trim()) {
              if (!isNew && d.layers.length === 1) {
                UI.toast('Cannot delete the only layer');
                return false;
              }
              d.layers.splice(d.layers.indexOf(layer), 1);
              d.activeIndex = clamp(isNew ? prevActive : d.activeIndex - 1, 0, d.layers.length - 1);
              if (isNew) { d.invalidate(); App.updateUI(); App.requestRender(); return; }
              d.commit('Delete Text');
              return;
            }
            layer.name = t.text.split('\n')[0].slice(0, 32) || 'Text';
            Object.assign(App.opts.text, { font: t.font, size: t.size, bold: t.bold, italic: t.italic });
            d.commit(isNew ? 'Add Text' : 'Edit Text');
          },
        },
      ],
    });
    setTimeout(() => { area.focus(); area.select(); }, 0);
  },

  /** Parameter dialog with live preview for an adjustment/filter. */
  filter(key, def, run) {
    const values = Object.fromEntries(def.params.map((p) => [p.id, p.value]));
    let previewOn = true;
    let pending = 0;
    const schedule = () => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => run.preview(previewOn ? values : null));
    };
    const fields = def.params.map((p) => {
      if (p.type === 'check') {
        return UI.checkbox({ label: p.label, checked: p.value, onChange: (v) => { values[p.id] = v; schedule(); } });
      }
      return UI.range({
        label: p.label, min: p.min, max: p.max, step: p.step || 1, value: p.value, unit: p.unit,
        onInput: (v) => { values[p.id] = v; schedule(); },
      }).el;
    });
    const preview = UI.checkbox({ label: 'Preview', checked: true, onChange: (v) => { previewOn = v; schedule(); } });
    schedule();
    UI.dialog({
      title: def.title, width: 440,
      content: [...fields, el('div', { class: 'dialog-row-right' }, preview)],
      buttons: [
        { label: 'Cancel', cancel: true, onClick: () => { cancelAnimationFrame(pending); run.cancel(); } },
        { label: 'OK', primary: true, onClick: () => { cancelAnimationFrame(pending); run.apply(values); } },
      ],
    });
  },

  shortcuts() {
    const rows = [];
    const toolRows = TOOL_ORDER.map((id) => [Tools[id].name, Tools[id].hotkey]);
    for (const [name, key] of toolRows) rows.push(el('tr', null, el('td', null, name), el('td', null, el('kbd', null, key))));
    const extra = [
      ['Pan', 'Space + drag / middle mouse'],
      ['Zoom', 'Mouse wheel'],
      ['Brush size', '[  ]'],
      ['Swap / reset colours', 'X  /  D'],
      ['Apply / cancel crop or transform', 'Enter / Esc'],
      ['Nudge layer (Move tool)', 'Arrows (Shift = 10px)'],
      ['Add / subtract selection', 'Shift / Alt'],
    ];
    for (const [a, b] of extra) rows.push(el('tr', null, el('td', null, a), el('td', null, el('kbd', null, b))));
    const cmds = Object.entries(SHORTCUTS).filter(([, c]) => COMMAND_LABELS[c]);
    const seen = new Set();
    for (const [combo, cmd] of cmds) {
      if (seen.has(cmd)) continue;
      seen.add(cmd);
      rows.push(el('tr', null, el('td', null, COMMAND_LABELS[cmd]), el('td', null, el('kbd', null, formatShortcut(combo)))));
    }
    UI.dialog({
      title: 'Keyboard Shortcuts', width: 520,
      content: el('div', { class: 'shortcut-table' }, el('table', null, rows)),
      buttons: [{ label: 'Close', primary: true }],
    });
  },

  about() {
    UI.dialog({
      title: 'About PhotoPee', width: 420,
      content: [
        el('p', { class: 'dialog-text' }, el('b', null, 'PhotoPee'), ' — a free, ad-free image editor that runs entirely on your own computer.'),
        el('p', { class: 'dialog-text muted' }, 'Nothing is uploaded anywhere: your images never leave your browser. Layers, selections, filters, adjustments, text, shapes, transform, and unlimited-ish undo.'),
      ],
      buttons: [{ label: 'Close', primary: true }],
    });
  },
};
