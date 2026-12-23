# Local Notebook

A notebook for documents that runs entirely in the browser. People keep files from their PC in groups, read them, draw on PDFs, edit Markdown and sketch on whiteboards. There is no server and no account. `README.md` describes every feature for users.

## Always

- **Keep the README current.** Whenever a core feature is added, changed or removed, check `README.md` and update it if it no longer matches: the list of file types, the features, the shortcuts and "Good to know". It explains the app to its users in plain words, so leave technical details out.
- Work locally. When a change is finished and tested, commit it and push it to `main`, so the working folder stays clean. Every push to `main` publishes the site.
- Fetch before you start. The code is also edited by hand, so build on what is there and never overwrite it.
- Keep it simple. Prefer less UI and less code over more options.
- The repository is public. Never put personal details in the code, the docs or the commits.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` | Type check and build to `dist` |
| `npx tsc` | Type check only |
| `npm test` | Unit tests |
| `npm run test:e2e` | Browser tests. They run the built app, so build first |

The browser tests need Chrome. Set `CHROME_PATH` if it is not in the usual place. One part can run alone, such as `node tests/e2e-office.mjs`. Screenshots go to `test-output/`, which is worth a look after any visual change, in light and dark.

## Stack

React 19, TypeScript, Vite and Tailwind 4. Icons come from `lucide-react`. There is no router and no state library.

## Where things are

- `src/App.tsx`: the layout, what is open, and every change to groups, files and whiteboards.
- `src/components/`: one viewer per kind of file (`PdfDocument`, `MarkdownDocument`, `BookDocument`, `OfficeDocument`), plus `Whiteboard`, `Sidebar`, `Home` and the shared parts in `ui.tsx`.
- `src/components/OpenFile.tsx`: used by every viewer to load a file, ask for permission and explain a file that cannot be opened. Throw `CannotOpen` to give a reason.
- `src/lib/store.ts`: everything the app remembers, in IndexedDB. Small settings use `useSaved`, in localStorage.
- `src/lib/files.ts`: supported file types and the system file pickers.
- `src/lib/folder-sync.ts`: groups that follow a folder on the PC.
- `src/lib/pdf-ink.ts`: drawings, stored as standard PDF annotations so other PDF apps show them.
- `src/vendor/foliate-js/`: the book reader, copied in. Its README lists our changes, so add any new one there.

To support a new file type: add it to `files.ts`, write a viewer with `OpenFile`, choose it in `App.tsx`, give it an icon in `ui.tsx`, and add a browser test.

## Rules that are easy to break

- Files are linked, never copied or uploaded. Only change a file on disk when the user saves, and let them choose the original or a copy each time.
- Nothing may load from the internet. Books, Markdown and Office files come from strangers, so scripts in them must never run. The content rules in `vite.config.ts` enforce this. Do not loosen them.
- Changes to file links go through `withFilesLocked`, because several tabs can be open.
- People already have data saved in their browser. Keep old saved data readable when its shape changes.
- The site lives under a subpath, so keep asset paths relative.
- `@silurus/ooxml` and `@silurus/ooxml-legacy-office` must be the exact same version.
- Load heavy viewers with a dynamic import, so the app itself starts fast.
- Only Chrome and Edge can open and save files. Brave needs a setting turned on.

## Look

- Black, white and neutral grays only. No accent color and no blue tint. Use the color names from `src/index.css` instead of fixed colors, and check both modes.
- In dark mode the sidebars are fully black and the document area is slightly lighter.
- Separate panels with small gaps, thin faint borders and slightly rounded corners.
- The app and each document have separate light and dark switches.

## Words and code

- Plain, short sentences in the app and the README. No emojis and no em dashes.
- The app is general purpose. Do not describe it as being for students or classes.
- Comments explain why, not what. Match the code around them.
