# PhotoPee

A free, ad-free image editor in the spirit of [Photopea](https://www.photopea.com/) that runs entirely on your own computer. Your images never leave your browser.

![PhotoPee screenshot](docs/screenshot.png)

## Use it online

PhotoPee is also hosted on GitHub Pages: **https://dclnc.github.io/photo-pee/**

It's the same app. Everything still runs in your browser and your images are never uploaded anywhere. Because the page is served over HTTPS, Chrome and Edge get the native **Save As** dialog there too.

## Running it locally

There is **nothing to install** and no dependencies. Use one of these:

- **Double-click `index.html`.** It opens in your browser and works straight from disk.
- **Windows:** double-click `start.bat`. **Mac/Linux:** run `./start.sh`.
  These start a tiny local server at `http://localhost:5170` and open your browser. If Node.js isn't installed, they open `index.html` directly instead.
- **With Node.js:**

  ```bash
  node server.js
  ```

  The server only listens on `localhost` and only serves the app's own files. Pass `--no-open` to skip opening the browser, or a number to choose the port (`node server.js 8080`).

The local server is optional. It lets Chrome and Edge use the native **Save As** dialog, and it makes copying images to the system clipboard more reliable. When you open `index.html` directly, files are saved to your Downloads folder.

Use a recent Chrome, Edge, Firefox or Safari.

## Features

| Area | What's there |
|---|---|
| **Files** | Open PNG, JPG, WebP, GIF, BMP and SVG. Drag and drop or paste (Ctrl+V). Open a file as a new layer. Keep several documents open in tabs. Save and reopen layered projects (`.ppee`). Export to PNG, JPG or WebP with a quality setting. |
| **Layers** | New, duplicate, delete, rename, drag to reorder, show and hide, opacity, 16 blend modes, merge down, merge visible, flatten, layer via copy or cut, editable text layers. |
| **Tools** | Move (drag selected pixels, auto-select a layer), rectangle, ellipse and lasso select, magic wand, crop, eyedropper, brush (pen pressure), eraser, clone stamp, paint bucket, gradient (linear or radial), text, shapes (rectangle, rounded, ellipse, line, arrow), hand, zoom. |
| **Selections** | Add, subtract or intersect (Shift/Alt), select all, inverse, select a layer's pixels, feather, expand, contract. Painting, fills and filters stay inside the selection. |
| **Edit** | Unlimited-ish undo and redo with a clickable History panel. Cut, copy, copy merged and paste (also to and from other apps). Clear, fill. Free transform: scale, rotate and move, with Shift to constrain. |
| **Image** | Image size, canvas size (with anchor), rotate 90°/180°, flip, crop to selection, trim transparent pixels. |
| **Adjustments** | Brightness/Contrast, Levels, Exposure, Hue/Saturation (with colorize), Vibrance, Color Balance, Invert, Desaturate, Sepia, Threshold, Posterize. All have a live preview. |
| **Filters** | Gaussian Blur, Unsharp Mask, Sharpen, Add Noise, Pixelate, Vignette, Emboss, Find Edges. |

Press **F1** in the app for the full list of keyboard shortcuts. The main ones:

| | |
|---|---|
| Tools | `V` move · `M` select · `L` lasso · `W` wand · `C` crop · `I` eyedropper · `B` brush · `E` eraser · `S` clone · `G` bucket/gradient · `T` text · `U` shape · `H` hand · `Z` zoom |
| Brush size | `[` / `]` |
| Colours | `X` swap · `D` reset |
| Pan / zoom | Hold `Space` and drag (or use the middle mouse button) · mouse wheel zooms · `Ctrl+0` fits the image · `Ctrl+1` shows it at 100% |
| Edit | `Ctrl+Z` / `Ctrl+Shift+Z` undo/redo · `Ctrl+Alt+T` free transform · `Ctrl+A` / `Ctrl+D` select all / deselect · `Del` clear · `Alt+Backspace` fill |
| File | `Ctrl+Alt+N` new · `Ctrl+O` open · `Ctrl+S` save project · `Ctrl+Shift+S` export |

Browsers reserve Ctrl+N, Ctrl+T and Ctrl+W for their own windows and tabs, so those commands use **Ctrl+Alt** instead.

## How it's built

The app is plain HTML, CSS and JavaScript with no frameworks, no build step and no dependencies. It uses classic `<script>` tags (not ES modules), which is what lets `index.html` work from a double-click.

```
index.html        app shell
css/style.css     dark UI theme
js/util.js        DOM, canvas and colour helpers
js/layer.js       Layer (a positioned canvas, or a text layer)
js/selection.js   selection masks, flood fill, marching ants
js/doc.js         Document: layer stack, compositing, history, geometry
js/filters.js     adjustments and filters (pure ImageData functions)
js/tools.js       all tools, including free transform
js/ui.js          menus, dialogs, controls, Layers and History panels
js/dialogs.js     New, Image Size, Export, Text and filter dialogs
js/io.js          open, save project, export
js/app.js         app controller: view, input, commands, menus, shortcuts
server.js         optional zero-dependency localhost server
```

**Undo.** History entries are full snapshots of the document. They stay cheap because they share layer canvases: canvases are never modified in place. Each edit first swaps in a fresh copy (`Layer.mutable()` / `coverRect()` / `prepareForPaint()`), so unchanged layers cost nothing to keep around.

**Selections** are document-sized alpha masks. The marching ants are computed once per selection change, as vector edges, so they stay crisp at any zoom level.

## Deploying to GitHub Pages

`.github/workflows/pages.yml` publishes the app (`index.html`, `favicon.svg`, `css/`, `js/`) every time `main` changes. To turn it on for a repository the first time, go to **Settings → Pages** and set **Source** to **GitHub Actions**. You can also run the workflow by hand from the **Actions** tab.
