# Local Notebook

Keep your class PDFs in groups, draw on them and save, all in the browser. No account and no server.

- A home page with all whiteboards and groups. Refreshing reopens what you had open.
- Groups in the sidebar, one per class, with groups inside groups if you like. Press + to link PDFs from your PC. Drag a group to reorder it.
- Star a PDF to keep it under Favorites, and drag to reorder those too.
- Link a folder to a group (pencil on the group) and its PDFs appear by themselves. Subfolders with PDFs become groups inside it. The app looks each time you open it or come back to it. The browser may want one click first.
- Pen, highlighter, rectangle and circle in any color, stroke eraser, undo and redo.
- Zoom, fit width, fit page. Dark mode also darkens the PDF, but not the saved file. Each PDF has its own light and dark switch, for the ones that are dark already.
- Save to the original file or to a copy. Drawings are standard PDF annotations, so other PDF apps show them and you can still erase them here later.
- Whiteboards that save themselves.

Use Chrome or Edge. Firefox and Safari cannot save to files on your PC
([File System Access API](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access)).

Groups, whiteboards and unsaved drawings are stored in this browser (IndexedDB). They do not follow you to another PC, and clearing the site's data deletes them. The PDFs stay where they are on your disk.

## Run it

```
npm install
npm run dev
```

## Test

```
npm test
npm run build && npm run test:e2e
```

The browser test needs Chrome installed.

## Host it

`.github/workflows/deploy.yml` publishes to GitHub Pages on every push to `main`. Turn it on once under Settings, Pages, Source: GitHub Actions. `npm run build` also makes a plain static site in `dist` for any other host.

## Shortcuts

B pen, 1 to 4 pen size, F next color, L highlighter, R rectangle, C circle (hold Shift for equal sides), E eraser, H move (or hold Space), Ctrl+Z undo, Ctrl+Y redo, Ctrl+S save, Ctrl+wheel zoom, Alt+Up and Alt+Down move the focused group or favorite.
