'use strict';
/* Generic UI building blocks: menus, dialogs, form controls, toasts, panels. */

const UI = {
  dialogs: [],
  openDropdowns: [],
  openMenuBtn: null,

  /* ---------- toast ---------- */
  toast(msg, ms = 2600) {
    let host = $('#toasts');
    if (!host) { host = el('div', { id: 'toasts' }); document.body.append(host); }
    const t = el('div', { class: 'toast' }, msg);
    host.append(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms);
  },

  /* ---------- form controls ---------- */
  range({ label, min, max, step = 1, value, unit = '', onInput, onChange, compact = false }) {
    const slider = el('input', { type: 'range', min, max, step, value });
    const num = el('input', { type: 'number', class: 'num', min, max, step, value });
    slider.addEventListener('input', () => { num.value = slider.value; onInput?.(+slider.value); });
    slider.addEventListener('change', () => onChange?.(+slider.value));
    num.addEventListener('input', () => {
      if (num.value === '' || isNaN(+num.value)) return;
      const v = clamp(+num.value, +min, +max);
      slider.value = v;
      onInput?.(v);
    });
    num.addEventListener('change', () => { num.value = slider.value; onChange?.(+slider.value); });
    const row = el('div', { class: 'field range-field' + (compact ? ' compact' : '') },
      el('label', null, label), slider, num, unit ? el('span', { class: 'unit' }, unit) : null);
    return {
      el: row,
      get value() { return +slider.value; },
      set value(v) { slider.value = v; num.value = v; },
    };
  },

  checkbox({ label, checked, onChange }) {
    const input = el('input', { type: 'checkbox', checked: !!checked });
    input.addEventListener('change', () => onChange?.(input.checked));
    const node = el('label', { class: 'check' }, input, el('span', null, label));
    node.input = input;
    return node;
  },

  select({ options, value, onChange }) {
    const s = el('select', null, options.map(([v, l]) => el('option', { value: v }, l)));
    s.value = value;
    // Blur afterwards so keyboard shortcuts work again (and don't type-ahead the select).
    s.addEventListener('change', () => { onChange?.(s.value); s.blur(); });
    return s;
  },

  field(label, ...controls) {
    return el('div', { class: 'field' }, el('label', null, label), ...controls);
  },

  /* ---------- dialogs ---------- */
  dialog({ title, content, buttons = [], width, onClose }) {
    const backdrop = el('div', { class: 'dialog-backdrop' });
    const box = el('div', { class: 'dialog', style: width ? { width: width + 'px' } : null });
    const header = el('div', { class: 'dialog-title' }, el('span', null, title),
      el('button', { class: 'dialog-x', title: 'Close', onclick: () => cancel() }, icon('close')));
    const body = el('div', { class: 'dialog-body' }, content);
    const footer = el('div', { class: 'dialog-footer' },
      buttons.map((b) => el('button', { class: 'btn' + (b.primary ? ' primary' : ''), onclick: () => run(b) }, b.label)));
    box.append(header, body);
    if (buttons.length) box.append(footer);
    backdrop.append(box);
    document.body.append(backdrop);

    let closed = false;
    const api = { el: box, body, close, cancel };
    function run(b) {
      const r = b.onClick ? b.onClick(api) : undefined;
      if (r !== false) close();
    }
    function cancel() {
      const cb = buttons.find((b) => b.cancel);
      if (cb) run(cb); else close();
    }
    function close() {
      if (closed) return;
      closed = true;
      backdrop.remove();
      UI.dialogs.splice(UI.dialogs.indexOf(api), 1);
      onClose?.();
    }
    api.onKey = (e) => {
      if (e.isComposing || e.keyCode === 229) return; // IME is confirming a composition
      const inside = box.contains(e.target);
      if (e.key === 'Escape') { e.preventDefault(); cancel(); }
      else if (e.key === 'Enter' && !(inside && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'BUTTON'))) {
        const p = buttons.find((b) => b.primary);
        if (p) { e.preventDefault(); run(p); }
      }
    };
    UI.dialogs.push(api);

    // Drag by the title bar.
    header.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const r = box.getBoundingClientRect();
      const ox = e.clientX - r.left, oy = e.clientY - r.top;
      const move = (ev) => {
        box.style.position = 'fixed';
        box.style.margin = '0';
        box.style.left = clamp(ev.clientX - ox, 0, innerWidth - 60) + 'px';
        box.style.top = clamp(ev.clientY - oy, 0, innerHeight - 40) + 'px';
      };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
    });

    setTimeout(() => {
      const f = body.querySelector('[autofocus], input:not([type=range]):not([type=checkbox]), textarea, select');
      if (f) { f.focus(); if (f.select && f.type !== 'number') f.select?.(); }
      // Take focus off whatever opened the dialog so Enter can't re-trigger it.
      else (footer.querySelector('.primary') || footer.querySelector('button') || box.querySelector('button'))?.focus();
    }, 0);
    return api;
  },

  confirm(message, okLabel = 'OK') {
    return new Promise((resolve) => {
      let result = false;
      UI.dialog({
        title: 'Please confirm',
        content: el('p', { class: 'dialog-text' }, message),
        width: 380,
        buttons: [
          { label: 'Cancel', cancel: true },
          { label: okLabel, primary: true, onClick: () => { result = true; } },
        ],
        onClose: () => resolve(result),
      });
    });
  },

  promptNumber({ title, label, value, min, max, step = 1, unit = 'px' }) {
    return new Promise((resolve) => {
      let result = null;
      const r = UI.range({ label, min, max, step, value, unit });
      UI.dialog({
        title, content: r.el, width: 400,
        buttons: [
          { label: 'Cancel', cancel: true },
          { label: 'OK', primary: true, onClick: () => { result = r.value; } },
        ],
        onClose: () => resolve(result),
      });
    });
  },

  /* ---------- menus ---------- */
  buildMenubar(container, defs) {
    container.innerHTML = '';
    container.append(el('div', { class: 'brand' }, el('img', { src: 'favicon.svg', alt: '' }), 'PhotoPee'));
    for (const m of defs) {
      const btn = el('div', { class: 'menu-title' }, m.label);
      btn.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        if (UI.openMenuBtn === btn) UI.closeMenus();
        else UI.openMenu(btn, m);
      });
      btn.addEventListener('mouseenter', () => {
        if (UI.openMenuBtn && UI.openMenuBtn !== btn) UI.openMenu(btn, m);
      });
      container.append(btn);
    }
    document.addEventListener('mousedown', (e) => {
      if (!e.target.closest('.menu-dropdown')) UI.closeMenus();
    });
    window.addEventListener('blur', () => UI.closeMenus());
  },

  openMenu(btn, m) {
    UI.closeMenus();
    const r = btn.getBoundingClientRect();
    const dd = UI.buildDropdown(m.items, 0);
    dd.style.left = r.left + 'px';
    dd.style.top = r.bottom + 'px';
    document.body.append(dd);
    UI.fitOnScreen(dd);
    btn.classList.add('open');
    UI.openMenuBtn = btn;
  },

  closeMenus() {
    for (const d of UI.openDropdowns) d.remove();
    UI.openDropdowns = [];
    UI.openMenuBtn?.classList.remove('open');
    UI.openMenuBtn = null;
  },

  closeDropdownsAbove(level) {
    UI.openDropdowns = UI.openDropdowns.filter((d) => {
      if (+d.dataset.level > level) { d.remove(); return false; }
      return true;
    });
  },

  fitOnScreen(dd) {
    const r = dd.getBoundingClientRect();
    if (r.right > innerWidth) dd.style.left = Math.max(0, innerWidth - r.width - 4) + 'px';
    if (r.bottom > innerHeight) dd.style.top = Math.max(0, innerHeight - r.height - 4) + 'px';
  },

  buildDropdown(items, level) {
    const dd = el('div', { class: 'menu-dropdown', 'data-level': level });
    const list = typeof items === 'function' ? items() : items;
    for (const it of list) {
      if (it === '-') { dd.append(el('div', { class: 'menu-sep' })); continue; }
      const disabled = it.enabled ? !it.enabled() : false;
      const checked = it.checked ? it.checked() : false;
      const row = el('div', { class: 'menu-item' + (disabled ? ' disabled' : '') },
        el('span', { class: 'mi-check' }, checked ? '✓' : ''),
        el('span', { class: 'mi-label' }, it.label),
        el('span', { class: 'mi-shortcut' }, it.submenu ? '▸' : formatShortcut(it.shortcut)));
      row.addEventListener('mouseenter', () => {
        UI.closeDropdownsAbove(level);
        if (it.submenu && !disabled) {
          const r = row.getBoundingClientRect();
          const sub = UI.buildDropdown(it.submenu, level + 1);
          sub.style.left = r.right - 2 + 'px';
          sub.style.top = r.top - 4 + 'px';
          document.body.append(sub);
          const sr = sub.getBoundingClientRect();
          if (sr.right > innerWidth) sub.style.left = r.left - sr.width + 2 + 'px';
          UI.fitOnScreen(sub);
        }
      });
      if (!it.submenu) {
        row.addEventListener('mouseup', (e) => {
          e.stopPropagation();
          if (disabled) return;
          UI.closeMenus();
          it.action();
        });
      }
      dd.append(row);
    }
    UI.openDropdowns.push(dd);
    return dd;
  },

  /* ---------- tool options bar ---------- */
  buildOptions(container, tool, values) {
    container.innerHTML = '';
    container.append(el('div', { class: 'opt-tool' }, tool.icon ? icon(tool.icon) : null, el('span', null, tool.name)));
    for (const o of tool.options || []) {
      let node;
      switch (o.type) {
        case 'range': {
          const r = UI.range({
            label: o.label, min: o.min, max: o.max, step: o.step || 1, value: values[o.id], unit: o.unit, compact: true,
            onInput: (v) => { values[o.id] = v; App.requestRender(); },
          });
          node = r.el;
          break;
        }
        case 'check':
          node = UI.checkbox({ label: o.label, checked: values[o.id], onChange: (v) => { values[o.id] = v; } });
          break;
        case 'select':
          node = el('label', { class: 'opt-select' }, o.label ? el('span', null, o.label) : null,
            UI.select({ options: o.options, value: values[o.id], onChange: (v) => { values[o.id] = v; App.requestRender(); } }));
          break;
        case 'segmented': {
          node = el('div', { class: 'segmented', title: o.title || '' });
          for (const [v, l] of o.options) {
            const b = el('button', { class: values[o.id] === v ? 'on' : '' }, l);
            b.addEventListener('click', () => {
              values[o.id] = v;
              for (const x of node.children) x.classList.toggle('on', x === b);
            });
            node.append(b);
          }
          break;
        }
        case 'button':
          node = el('button', { class: 'btn small' + (o.primary ? ' primary' : ''), onclick: o.action }, o.label);
          break;
        case 'info':
          node = el('span', { class: 'opt-info', id: o.id ? 'opt-' + o.id : null }, typeof o.text === 'function' ? o.text() : o.text || '');
          break;
        case 'sep':
          node = el('span', { class: 'opt-sep' });
          break;
      }
      if (node) container.append(node);
    }
  },
};

/* ---------- layers + history panels ---------- */

const Panels = {
  init() {
    const blend = UI.select({
      options: BLEND_MODES, value: 'source-over',
      onChange: (v) => {
        const d = App.doc, l = d?.activeLayer;
        if (!l) return;
        l.blend = v;
        d.commit('Blend Mode');
      },
    });
    blend.id = 'layer-blend';
    blend.title = 'Blend mode';
    const opacity = UI.range({
      label: 'Opacity', min: 0, max: 100, value: 100, unit: '%', compact: true,
      onInput: (v) => {
        const d = App.doc, l = d?.activeLayer;
        if (!l) return;
        l.opacity = v / 100;
        d.invalidate();
        App.requestRender();
      },
      onChange: () => { if (App.doc?.activeLayer) App.doc.commit('Opacity'); },
    });
    this.opacity = opacity;
    $('#layer-controls').append(blend, opacity.el);

    const btn = (ic, title, cmd) => el('button', { class: 'icon-btn', title, onclick: () => App.run(cmd) }, icon(ic));
    $('#layer-buttons').append(
      btn('newLayer', 'New layer', 'newLayer'),
      btn('duplicate', 'Duplicate layer', 'duplicateLayer'),
      btn('up', 'Move layer up', 'layerUp'),
      btn('down', 'Move layer down', 'layerDown'),
      btn('merge', 'Merge down', 'mergeDown'),
      btn('trash', 'Delete layer', 'deleteLayer'),
    );
  },

  renderLayers(doc) {
    const list = $('#layers-list');
    list.innerHTML = '';
    const blend = $('#layer-blend');
    const l = doc?.activeLayer;
    blend.disabled = !l;
    blend.value = l ? l.blend : 'source-over';
    this.opacity.value = l ? Math.round(l.opacity * 100) : 100;
    if (!doc) return;

    for (let i = doc.layers.length - 1; i >= 0; i--) {
      const layer = doc.layers[i];
      const row = el('div', { class: 'layer-row' + (i === doc.activeIndex ? ' active' : '') + (layer.visible ? '' : ' hidden-layer'), draggable: 'true' });
      const eye = el('button', {
        class: 'layer-eye', title: 'Toggle visibility',
        onclick: (e) => {
          e.stopPropagation();
          layer.visible = !layer.visible;
          doc.commit(layer.visible ? 'Show Layer' : 'Hide Layer');
        },
      }, icon(layer.visible ? 'eye' : 'eyeOff'));
      const thumb = this.thumb(doc, layer);
      thumb.title = 'Ctrl+click to select the layer\'s pixels';
      thumb.addEventListener('click', (e) => {
        if (e.ctrlKey || e.metaKey) {
          e.stopPropagation();
          doc.setSelection(Sel.fromAlpha(layer, doc.width, doc.height));
          doc.commit('Select Layer Pixels');
        }
      });
      const name = el('div', { class: 'layer-name' },
        layer.type === 'text' ? el('span', { class: 'badge' }, 'T') : null,
        el('span', { class: 'layer-label' }, layer.name));
      name.addEventListener('dblclick', (e) => { e.stopPropagation(); this.rename(name, doc, layer); });
      row.append(eye, thumb, name);
      row.addEventListener('click', () => {
        if (doc.activeIndex === i) return;
        App.finishTransient();
        doc.activeIndex = i;
        App.updateUI();
      });
      row.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/x-layer', String(i));
        e.dataTransfer.effectAllowed = 'move';
      });
      row.addEventListener('dragover', (e) => {
        if (!e.dataTransfer.types.includes('text/x-layer')) return;
        e.preventDefault();
        const r = row.getBoundingClientRect();
        const above = e.clientY < r.top + r.height / 2;
        row.classList.toggle('drop-above', above);
        row.classList.toggle('drop-below', !above);
      });
      row.addEventListener('dragleave', () => row.classList.remove('drop-above', 'drop-below'));
      row.addEventListener('drop', (e) => {
        row.classList.remove('drop-above', 'drop-below');
        // File drops also land here; let them bubble to the window handler.
        if (!e.dataTransfer.types.includes('text/x-layer')) return;
        const from = parseInt(e.dataTransfer.getData('text/x-layer'), 10);
        if (!(from >= 0 && from < doc.layers.length)) return;
        e.preventDefault();
        e.stopPropagation();
        const r = row.getBoundingClientRect();
        const above = e.clientY < r.top + r.height / 2;
        let to = above ? i + 1 : i; // index in bottom-to-top order
        if (from < to) to--;
        if (from === to) return;
        App.finishTransient();
        const [moved] = doc.layers.splice(from, 1);
        doc.layers.splice(to, 0, moved);
        doc.activeIndex = to;
        doc.commit('Reorder Layers');
      });
      list.append(row);
    }
  },

  thumb(doc, layer) {
    const TW = 44, TH = 32;
    const s = Math.min(TW / doc.width, TH / doc.height);
    const w = Math.max(1, Math.round(doc.width * s)), h = Math.max(1, Math.round(doc.height * s));
    const c = createCanvas(w, h);
    c.className = 'layer-thumb';
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(layer.canvas, layer.x * s, layer.y * s, layer.width * s, layer.height * s);
    return el('div', { class: 'thumb-wrap' }, c);
  },

  rename(nameEl, doc, layer) {
    const input = el('input', { type: 'text', class: 'rename', value: layer.name });
    nameEl.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      const v = input.value.trim();
      if (save && v && v !== layer.name) {
        layer.name = v;
        doc.commit('Rename Layer');
      } else App.updateUI();
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
  },

  renderHistory(doc) {
    const list = $('#history-list');
    list.innerHTML = '';
    if (!doc) return;
    doc.history.forEach((s, i) => {
      const row = el('div', {
        class: 'hist-row' + (i === doc.historyIndex ? ' active' : '') + (i > doc.historyIndex ? ' future' : ''),
        onclick: () => { App.cancelTool(); doc.jumpTo(i); },
      }, s.label);
      list.append(row);
    });
    const active = list.querySelector('.active');
    if (active) active.scrollIntoView({ block: 'nearest' });
  },
};
