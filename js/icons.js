'use strict';
/* Inline SVG icons (24×24, stroke-based). */

const ICONS = {
  move: '<path d="M12 3v18M3 12h18M12 3 9.5 5.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5"/>',
  marquee: '<rect x="4" y="5" width="16" height="14" stroke-dasharray="3 2.2"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="9" ry="7" stroke-dasharray="3 2.2"/>',
  lasso: '<path d="M8.5 17.4C5 16.6 3 14.4 3 11.8 3 8 7.1 5 12 5s9 3 9 6.6-3.9 6-8.6 6c-1.4 0-2.7-.2-3.9-.6"/><circle cx="8" cy="17.6" r="1.6"/><path d="M7.4 19.1c0 1.2-.6 2.1-1.8 2.9"/>',
  wand: '<path d="M4 20 14.5 9.5"/><path d="m13 8 3 3"/><path d="M17 2.5v3M20.5 4 18.5 6M21.5 9h-3M12.5 4l1.5 1.5"/>',
  crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M2 6h14a2 2 0 0 1 2 2v14"/>',
  eyedropper: '<path d="m2.5 21.5 1-4 9.3-9.3 3 3-9.3 9.3z"/><path d="m14 6 3-3a2.1 2.1 0 0 1 3 3l-3 3"/><path d="m11.5 5.5 7 7"/>',
  brush: '<path d="m19.5 2.5 2 2-9 9.5-2.5-2.5z"/><path d="M9.5 12.5c-2.5-.5-4.5 1-5 3.2-.4 1.7-1 3.3-2.5 4.3 3 .8 7 .4 8.6-2.6.8-1.4.6-3.4-1.1-4.9z"/>',
  eraser: '<path d="m7 21-4.3-4.3a1 1 0 0 1 0-1.4l9.6-9.6a1 1 0 0 1 1.4 0l5.6 5.6a1 1 0 0 1 0 1.4L11 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
  clone: '<path d="M10 3h4v5.5l4 2.5V14H6v-3l4-2.5z"/><path d="M5 17h14v4H5z"/>',
  bucket: '<path d="m19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2a2 2 0 0 0 2.8 0L19 11Z"/><path d="m5 2 5 5"/><path d="M2 13h15"/><path d="M22 20a2 2 0 1 1-4 0c0-1.6 1.7-2.4 2-4 .3 1.6 2 2.4 2 4Z"/>',
  gradient: '<defs><linearGradient id="ic-grad" x1="0" x2="1"><stop offset="0" stop-color="currentColor"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><rect x="3" y="4" width="18" height="16" rx="2" fill="url(#ic-grad)"/>',
  text: '<path d="M4 7V4h16v3"/><path d="M12 4v16"/><path d="M9 20h6"/>',
  shape: '<rect x="3" y="3" width="11" height="11" rx="1"/><circle cx="15.5" cy="15.5" r="5.5"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10.5V4a1.5 1.5 0 0 1 3 0v6.5M14 10.5V5.5a1.5 1.5 0 0 1 3 0V12M17 9.5a1.5 1.5 0 0 1 3 0V15a7 7 0 0 1-7 7h-1.5a6.5 6.5 0 0 1-5.2-2.6L3.3 15.2a1.5 1.5 0 0 1 2.3-1.9L8 16"/>',
  zoom: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m21 21-5.5-5.5M10.5 7.5v6M7.5 10.5h6"/>',
  swap: '<path d="M7 5h8a4 4 0 0 1 4 4v8"/><path d="m16 14 3 3 3-3"/><path d="m10 2-3 3 3 3"/>',
  newLayer: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M12 8v8M8 12h8"/>',
  duplicate: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.7 3.6M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/>',
  merge: '<path d="M8 3v5l4 4 4-4V3"/><path d="M12 12v9"/><path d="m8 17 4 4 4-4"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M12 12v6M9 15h6"/>',
  folder: '<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
};

function icon(name, cls = '') {
  return el('span', {
    class: 'icon ' + cls,
    html: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`,
  });
}
