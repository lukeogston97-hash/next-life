# Next Life

Luke's online survival game, and a social experiment: one shared world where everything stays as players leave it. You live one person in real time, you'll probably die alone, then you start a new person in the world the people before you left behind. Built with Claude in small steps, over years.

**The foundation is Luke's vision document, docs/vision.md: read it before any significant decision. Decisions made since, which win where they differ: docs/plan.md (the direction is being reworked since 8 Dec 2026: read its first section). One file per area in docs/design/ (read only the one you're changing). How we work: docs/working.md.**

## Rules that always apply
- Plays in a browser on phones and computers, from a link. Every change has to work on both.
- The look is bright, stylised 3D (Luke, 8 Dec 2026, after Prison Architect 2 screenshots; it was realistic before): chunky shapes made in code, colours in content/world.json (look), Next Life's own shapes and characters, never a copy. Luke is very particular about the look: don't restyle without asking. docs/design/world-look.md.
- Identity: the NEXT LIFE wordmark is white uppercase Jost (weight 400 since 8 Dec 2026), widely spaced, with a faint colour fringe; the interface is Inter (docs/design/brand.md).
- Real time for everything, 1:1: one world clock (Darwin time for now, probably UTC at the full release), the sun, moon and stars where they really are, and later needs, growing and ageing.
- Persistent: what players change stays changed. A cut tree is gone until someone plants one. Everything is reset once, at 1.0.
- One person per player. Death is permanent. Your person keeps living while you're away, and can die then.
- No stealing and no killing between players.
- Smooth beats pretty: the game must always load and run smoothly on phones and computers.
- Words players see: only what Luke has asked for or approved. Ask before adding any. Never say the clock is Darwin's. Australian spelling, no em-dashes.
- Writing for Luke: short, plain words, bullet lists with "- ", no em-dashes. Ask questions with tappable options.
- Content goes in content/*.json (data), not code, wherever possible.
- Never handle Luke's passwords or keys.

## How to work
- Build for the future, develop for the present. Do only the task asked for. Nothing in docs/vision.md is a request to build it now. Suggest out-of-scope ideas separately instead of building them, and ask Luke before any decision that could change the game's direction.
- Small steps, a couple of things at a time. Test first: push to `main` and Luke tries the test link, https://next-life.pages.dev/test/ (never give it to players). Release only when Luke says ("release", "publish"): `npm run release` (builds into release/), commit, push; the release link is https://next-life.pages.dev. Details: docs/working.md.
- Versions are Major.Minor.Patch in content/version.json. A test build only bumps "build"; patch goes up once per release; minor only when Luke says; 1.0.0 is the full game.
- What's new is content/whats-new.json: one entry per version, lines in "added" (+), "improved" (~) and "fixed" (−). The checks enforce the format.
- `npm run check` (types and tests) before every push. Cloudflare runs `npm run build`, which runs the checks first, so a failing check stops the deploy.
- `npm run budget` before pushing anything that adds to the world: it fails if a phone would draw too much. What's drawn must depend only on what's near you, never on the world's size.
- `npm run screens` saves screenshots (phone and computer, day and night) to tools/out/ when the look changes. Look at them before telling Luke it's done.
- When a decision is made, add it to its file in docs/design/ (and here only if it always applies).
- After each change, tell Luke in a few short lines what changed and what to try, and always give him the test link (Luke, 6 Dec 2026).

## Where things are
- index.html: the page and the loading screen. src/main.ts starts everything.
- release/: the saved release copy (made by `npm run release`, never edited by hand). site/: files for the site's root.
- src/ui/: the home screen and panels (Preact, TSX). src/ui/style.css has the look, src/ui/fonts.css the two typefaces.
- src/world/: drawing the world (three.js, WebGPU with a WebGL 2 fallback): renderer, sky, terrain, water, grass, trees, ferns, logs, rocks, litter (sticks and pebbles), camera (home screen) and follow (the camera while playing). shapes.ts builds the stylised shapes in code and reads the colours (content/world.json, look). player.ts walks your person where you tap. src/world/quality.ts has each setting's draw distances and budgets. src/world/view.ts puts it together; src/world/checks.ts has the views for checking the look.
- src/sim/: rules shared with the server. Plain TypeScript: no three.js, no page. The world clock, sun and moon, land and pond, layout, walking, paths (ways round things), needs, people, spawn, and the messages (protocol.ts).
- src/world/people/person.ts: the chunky, stylised people, made in code from a look (body, face, hair, clothes, walking). src/world/others.ts: other players. src/net/client.ts: talking to the server.
- server/: the game server (Cloudflare Worker + Durable Object per world, SQLite), deployed from main via wrangler.jsonc. docs/design/online.md.
- content/: game data. version.json, whats-new.json, words.json (every word players see), people.json, needs.json, world.json, server.json.
- tools/server-check.mjs and tools/together.mjs: online checks.
- Where outside code and fonts came from: docs/assets.md. The world and people are made in code (no textures or models).
- tests/: quick checks (vitest). tests/data.test.ts checks the content files fit together (colours, kinds, words); tests/body.test.ts checks people's bodies and walking. tools/screens.mjs: screenshots in Chrome. tools/budget.mjs: how much is drawn a frame.
