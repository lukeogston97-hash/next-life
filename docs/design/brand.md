# Brand and typography

Decided with Luke, 5 Dec 2026. He saw the first placeholder page (the name in thin, widely spaced capitals on a near-black page) and asked to make that the identity: "understated, premium and timeless", the identity of a serious, ambitious simulation game. He turned down a serif for the name.

## The wordmark: NEXT LIFE
- Jost (a thin geometric sans in the Futura tradition), weight about 260 (300 on small phone sizes so it doesn't break up).
- Always uppercase, with very generous letter spacing: 0.42em.
- Off-white (#f1f1ec), best on near-black.
- A subtle colour fringe on the letters: a faint red edge on the left and cyan on the right (CSS --mark-fringe, 0.016em each way at 34%). Luke liked how the first page showed this; keep it faint.
- Where it's used: the loading screen (centred on near-black) and the home screen. In CSS: --mark-font, --mark-track, --mark-fringe in src/ui/style.css (the loading screen repeats them in index.html, as it shows before the style sheet arrives).
- Don't add a tagline, symbol or other words to it without asking Luke.

## The interface: Inter
- Everything players read and tap uses Inter: menus, panels, What's new, settings, notes.
- Sentence case for buttons and titles (What's new, Settings), never all caps. The capitals are the wordmark's alone.

## Colours
- Near-black for the brand's own pages: #060a12 (the loading screen).
- Off-white text #f1f1ec, softer text at 66%, thin lines at 28%.
- The world supplies all other colour.

## Fonts in the code
- src/ui/fonts.css loads both (from Fontsource, SIL Open Font License), linked from index.html so the loading screen gets them early.
