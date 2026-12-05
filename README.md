# Next Life

A realistic online survival world where everything stays as players leave it. Live one life in real time, then start the next one in the world the people before you left behind.

In early development.

## What's here
- `src/`: the game (TypeScript). `src/world/` draws the world, `src/ui/` the menus, `src/sim/` the rules the server will share.
- `content/`: game data (version and What's new for now).
- `public/assets/`: textures and models (credits in `docs/assets.md`).
- `docs/`: the plan (`docs/plan.md`), decisions by area (`docs/design/`) and how we work (`docs/working.md`).
- `CLAUDE.md`: the rules Claude follows when building it.

## Running it
- `npm install`, then `npm run dev` for a local copy.
- `npm run check` runs the checks, `npm run build` checks and builds into `dist/`.
