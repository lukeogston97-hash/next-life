# Next Life

Luke's game. **Started again from zero on 8 Dec 2026**: nothing is built and nothing about the game is decided yet. Don't bring back anything from the old version (its idea, look, rules, code or docs) unless Luke asks. The old version stays in the git history (its last commit is c6dd7ef), only so Luke can bring something back if he wants to.

Luke wants Next Life built slowly and methodically, exactly how he imagines it.

## Links
- Test link: https://next-life.pages.dev/test/ (for Luke to try each change; never give it to players)
- Release link: https://next-life.pages.dev
- Both show a holding page with the name until something is built.

## Hosting (keep it working)
- Cloudflare Pages project `next-life` rebuilds the site on every push to `main`: it runs `npm run build` and publishes `dist/` (test copy in `dist/test/`, release copy at the root). Keep that command and folder when the real build is set up.
- The server is the `next-life` Worker (https://next-life.misty-glade-6e8e.workers.dev), deployed from `main` by Cloudflare Workers Builds using `wrangler.jsonc`. Luke finds this setup hard: keep the project, the Worker and their names as they are.
- `server/index.js` is an empty stand-in. It still exports the old `World` Durable Object only because Cloudflare won't deploy without it while the old world's saved data exists. Give the new server a new class name. Deleting `World` (a `deleted_classes` migration) deletes the old saved people for good: ask Luke first.

## Working with Luke
- One small step at a time: finish and test each one before the next. Do only what's asked; suggest extras separately.
- Ask before any decision about the game's direction, with tappable options. Don't ask about clear tasks.
- Write each decision down here (or in `docs/`) as Luke makes it.
- After every change: a few short lines on what changed and what to try, plus the test link.
- Release only when Luke says ("release", "publish").
- Writing: short, plain words, bullet lists with "- ", Australian spelling, no em-dashes.
- Never handle Luke's passwords or keys.
