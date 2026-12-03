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
    doc.modified = false;
    App.updateUI();
  },

  async loadProject(file) {
    const data = JSON.parse(await file.text());
    if (!data || !Array.isArray(data.layers) || !data.width || !data.height) throw new Error('Not a PhotoPee project');
    const doc = new Doc(data.width, data.height, data.name || baseName(file.name));
    for (const ld of data.layers) {
      const canvas = imageToCanvas(await loadImage(ld.data));
      doc.layers.push(new Layer({ ...ld, canvas, id: undefined }));
    }
    if (!doc.layers.length) doc.layers.push(new Layer({ name: 'Layer 1', canvas: createCanvas(doc.width, doc.height) }));
    doc.activeIndex = clamp(data.activeIndex ?? doc.layers.length - 1, 0, doc.layers.length - 1);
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
    if (!blob) throw new Error('Your browser could not encode this format');
    await IO.save(blob, `${name}.${format}`, format.toUpperCase() + ' image', { [mime]: ['.' + format.replace('jpg', 'jpg')] });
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
