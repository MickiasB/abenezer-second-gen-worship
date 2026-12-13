# Lyrics to slides

Paste song lyrics, get a PowerPoint (.pptx) in our worship deck style. Runs entirely in the browser; nothing is uploaded.

Live page: https://mickiasb.github.io/abenezer-second-gen-worship/

## How it works
- Put a label on its own line before each section: `[Verse 1]`, `[Chorus]`, `[Bridge]`, `[Outro]`. Labels are used exactly.
- No labels? Repeated sections are guessed as the chorus and bridge. Change a wrong guess in the dropdown.
- "Which parts?" accepts things like `chorus only`, `verse 1, chorus, bridge 2, chorus`, `chorus x2`.

## Files
- `src/logic.js` — section detection, "which parts" parsing, slide splitting, deck building (no DOM)
- `src/template.html` — the page (HTML, CSS, UI code)
- `vendor/` — PptxGenJS and JSZip (MIT-licensed libraries, unmodified)
- `build.py` — inlines everything into the single file `index.html`
- `index.html` — the built page that GitHub Pages serves. Do not edit by hand.

## Change it
1. Edit `src/logic.js` or `src/template.html`.
2. Run `python3 build.py`.
3. Commit and push `index.html` and the source. The live page updates in about a minute.
