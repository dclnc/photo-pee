'use strict';
/* Opening, saving and exporting. Project files (.ppee) are JSON with each
 * layer stored as a PNG data URL, so they keep layers, text and positions. */

const PROJECT_EXT = '.ppee';

const IO = {
  isProject(file) {
    return /\.(ppee|json)$/i.test(file.name);
  },

  /** Open files as new documents, or add them as layers to the current one. */
  async handleFiles(files, asLayers = false) {
    for (const file of files) {
      try {
        if (IO.isProject(file)) {
          App.addDoc(await IO.loadProject(file));
          continue;
        }
        if (!file.type.startsWith('image/') && !/\.(png|jpe?g|gif|webp|bmp|svg|ico|avif)$/i.test(file.name)) {
          UI.toast(`Unsupported file: ${file.name}`);
          continue;
        }
        const canvas = await blobToCanvas(file);
        if (asLayers && App.doc) {
          const d = App.doc;
          App.finishTransient();
          const layer = new Layer({
            name: baseName(file.name), canvas,
            x: Math.round((d.width - canvas.width) / 2), y: Math.round((d.height - canvas.height) / 2),
          });
          d.insertLayer(layer);
          d.commit('Place Image');
        } else {
          App.addDoc(Doc.fromCanvas(canvas, baseName(file.name)));
        }
      } catch (err) {
        console.error(err);
        UI.toast(`Could not open ${file.name}: ${err.message}`);
      }
    }
  },

  async saveProject(doc) {
    if (!doc) return;
    const data = {
      app: 'PhotoPee',
      version: 1,
      name: doc.name,
      width: doc.width,
      height: doc.height,
      activeIndex: doc.activeIndex,
      layers: doc.layers.map((l) => ({
        name: l.name, x: l.x, y: l.y, visible: l.visible, opacity: l.opacity, blend: l.blend,
        type: l.type, text: l.text, data: l.canvas.toDataURL('image/png'),
      })),
    };
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    await IO.save(blob, doc.name + PROJECT_EXT, 'PhotoPee project', { 'application/json': [PROJECT_EXT] });
    doc.markSaved();
    App.updateUI();
  },

  async loadProject(file) {
    const data = JSON.parse(await file.text());
    if (!data || !Array.isArray(data.layers)) throw new Error('Not a PhotoPee project');
    const W = Math.round(Number(data.width)), H = Math.round(Number(data.height));
    if (!(W >= 1 && H >= 1)) throw new Error('Not a PhotoPee project');
    if (sizeTooBig(W, H)) throw new Error(`project is too large (${W} × ${H}); the limit is ${SIZE_LIMIT_TEXT}`);
    const name = typeof data.name === 'string' && data.name ? data.name : baseName(file.name);
    const doc = new Doc(W, H, name);
    const num = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
    for (const ld of data.layers) {
      // Project files are untrusted: only embedded images, never remote URLs
      // (which would leak a request and taint the canvas), and only known fields.
      if (!ld || typeof ld.data !== 'string' || !/^data:image\//i.test(ld.data)) throw new Error('Invalid layer data');
      const canvas = imageToCanvas(await loadImage(ld.data));
      const t = ld.text;
      const isText = ld.type === 'text' && t && typeof t === 'object' && typeof t.text === 'string';
      doc.layers.push(new Layer({
        name: String(ld.name ?? 'Layer'),
        canvas,
        x: num(ld.x, 0), y: num(ld.y, 0),
        visible: ld.visible !== false,
        opacity: clamp(num(ld.opacity, 1), 0, 1),
        blend: BLEND_MODES.some(([m]) => m === ld.blend) ? ld.blend : 'source-over',
        type: isText ? 'text' : 'raster',
        text: isText ? {
          text: t.text,
          font: typeof t.font === 'string' ? t.font : 'Arial',
          size: clamp(num(t.size, 48), 1, 2000),
          color: typeof t.color === 'string' ? t.color : '#000000',
          bold: !!t.bold, italic: !!t.italic,
          align: ['left', 'center', 'right'].includes(t.align) ? t.align : 'left',
        } : null,
      }));
    }
    if (!doc.layers.length) doc.layers.push(new Layer({ name: 'Layer 1', canvas: createCanvas(doc.width, doc.height) }));
    const last = doc.layers.length - 1;
    doc.activeIndex = Number.isInteger(data.activeIndex) ? clamp(data.activeIndex, 0, last) : last;
    doc.commit('Open', true);
    return doc;
  },

  /** Flattened image of the document for export. */
  flatten(doc, opaqueBg = null) {
    const c = createCanvas(doc.width, doc.height);
    const ctx = c.getContext('2d');
    if (opaqueBg) {
      ctx.fillStyle = opaqueBg;
      ctx.fillRect(0, 0, c.width, c.height);
    }
    ctx.drawImage(doc.composite(), 0, 0);
    return c;
  },

  async exportImage(doc, format = 'png', quality = 0.92, name = doc.name) {
    const mime = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[format];
    const canvas = IO.flatten(doc, format === 'jpg' ? '#ffffff' : null);
    const blob = await canvasToBlob(canvas, mime, quality);
    // Unsupported types silently fall back to PNG rather than failing.
    if (!blob || blob.type !== mime) throw new Error('Your browser could not encode this format');
    const ext = format === 'jpg' ? /\.jpe?g$/i : new RegExp(`\\.${format}$`, 'i');
    name = name.replace(ext, '') || doc.name;
    await IO.save(blob, `${name}.${format}`, format.toUpperCase() + ' image', { [mime]: ['.' + format] });
  },

  /** Save via the native "Save as" dialog when available, otherwise download. */
  async save(blob, filename, description, accept) {
    if (window.showSaveFilePicker && window.isSecureContext) {
      try {
        const handle = await window.showSaveFilePicker({ suggestedName: filename, types: [{ description, accept }] });
        const w = await handle.createWritable();
        await w.write(blob);
        await w.close();
        UI.toast(`Saved ${handle.name}`);
        return;
      } catch (err) {
        if (err.name === 'AbortError') throw err;
        // Fall through to a plain download (e.g. permissions or unsupported type).
      }
    }
    downloadBlob(blob, filename);
  },
};
