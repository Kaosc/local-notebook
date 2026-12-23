Reads and lays out EPUB, MOBI and AZW3 books. Copied from https://github.com/johnfactotum/foliate-js at
commit 78914ae (MIT, see LICENSE). The author has no npm release: the package of that name on npm is
someone else's older copy. `vendor/zip.js` is BSD-3-Clause and `vendor/fflate.js` is MIT.

Changes made here:

- `paginator.js`, `fixed-layout.js`: the frame that shows a page no longer allows scripts. Upstream allows
  them because of a Safari bug, but this app needs Chrome or Edge anyway.
- `view.js`: opens EPUB and Kindle files only, and search and text to speech are gone, so the files they
  need are not here.
- `paginator.js`: closing a chapter while it is still being laid out no longer raises an error.
- `view.d.ts` is new and covers only what the app uses.
