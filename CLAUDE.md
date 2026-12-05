# Next Life

Luke's realistic online survival game, and a social experiment: one shared world where everything stays as players leave it. You live one person in real time, you'll probably die alone, then you start a new person in the world the people before you left behind. Built with Claude in small steps, over years.

**The idea, the pillars and every decision so far: docs/plan.md. One file per area in docs/design/ (read only the one you're changing). How we work: docs/working.md.**

## Rules that always apply
- Plays in a browser on phones and computers, from a link. Every change has to work on both.
- Realistic, not low poly. Luke is very particular about the look: don't restyle without asking.
- Identity: the NEXT LIFE wordmark is thin uppercase Jost, widely spaced, with a faint colour fringe; the interface is Inter (docs/design/brand.md).
- Real time for everything: one world clock (Darwin time, the same for everyone), the sun, moon and stars where they really are, and later needs, growing and ageing.
- Persistent: what players change stays changed. A cut tree is gone until someone plants one.
- One person per player. No hurting or stealing between players (for now).
- Words players see: only what Luke has asked for or approved. Ask before adding any. Never say the clock is Darwin's. Australian spelling, no em-dashes.
- Writing for Luke: short, plain words, bullet lists with "- ", no em-dashes. Ask questions with tappable options.
- Content goes in content/*.json (data), not code, wherever possible.
- Never handle Luke's passwords or keys.

## How to work
- Small steps, a couple of things at a time. Test first: push to `main` and Luke tries the test link, https://next-life.pages.dev/test/ (never give it to players). Release only when Luke says ("release", "publish"): `npm run release` (builds into release/), commit, push; the release link is https://next-life.pages.dev. Details: docs/working.md.
- Versions are Major.Minor.Patch in content/version.json. A test build only bumps "build"; patch goes up once per release; minor only when Luke says; 1.0.0 is the full game.
- What's new is content/whats-new.json: one entry per version, lines in "added" (+), "improved" (~) and "fixed" (−). The checks enforce the format.
- `npm run check` (types and tests) before every push. Cloudflare runs `npm run build`, which runs the checks first, so a failing check stops the deploy.
- `npm run screens` saves screenshots (phone and computer, day and night) to tools/out/ when the look changes. Look at them before telling Luke it's done.
- When a decision is made, add it to its file in docs/design/ (and here only if it always applies).
- After each change, tell Luke in a few short lines what changed and what to try.

## Where things are
- index.html: the page and the loading screen. src/main.ts starts everything.
- release/: the saved release copy (made by `npm run release`, never edited by hand). site/: files for the site's root.
- src/ui/: the home screen and panels (Preact, TSX). src/ui/style.css has the look, src/ui/fonts.css the two typefaces.
- src/world/: drawing the world (three.js, WebGPU with a WebGL 2 fallback): renderer, sky, terrain, grass, trees, rocks, camera.
- src/sim/: rules the server will share later. Plain TypeScript: no three.js, no page. The world clock, the sun and moon.
- content/: game data. version.json, whats-new.json (items and recipes later).
- public/assets/: textures and models. Where each came from: docs/assets.md.
- tests/: quick checks (vitest). tools/screens.mjs: screenshots in Chrome.
