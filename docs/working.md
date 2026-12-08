# How we work: links, versions, checks

## The two links
- One Cloudflare Pages site (project next-life, set up 5 Dec 2026) holds both copies of the game, like Pocket Life:
  - Release link: https://next-life.pages.dev
  - Test link: https://next-life.pages.dev/test/ (never give it to players)
- Everything goes on `main`. Every push rebuilds the site (`npm run build`, output `dist`): the test copy is built fresh from the latest code into /test/, and the release copy is whatever is saved in release/.
- Release, only when Luke says ("release", "publish"): `npm run release` builds the game into release/ (shown without "test"), then commit and push. Each release is its own commit, so going back is reverting it.
- site/ holds files for the site's root: _headers (hashed files kept for good, everything else checked every visit) and robots.txt (keeps /test/ out of search results).
- Until the first release, release/ is a holding page with the wordmark.
- The game's server is the next-life Worker (https://next-life.misty-glade-6e8e.workers.dev), deployed from main by Cloudflare Workers Builds using wrangler.jsonc. Keep it: it's where everyone's people live. docs/design/online.md.

## Versions
- Major.Minor.Patch in content/version.json, shown on the home screen like "v0.0.1 (test 1)".
- Major: 1.0.0 is the full game. Stay on 0.x until then.
- Minor: a big new stage. Only Luke decides when.
- Patch: once per release.
- Test builds: only "build" goes up. After a release the next round starts on the next patch at build 1.

## What's new
- content/whats-new.json: one entry per version, newest first. Test builds add their lines to the same entry.
- Empty for now (Luke, 8 Dec 2026): Next Life started fresh, so nothing is listed until there's something to play. Ask Luke before adding the first lines.
- Lines go in "added" (+, new things), "improved" (~, changes to what's there) and "fixed" (−, bug fixes). Only the lists an entry needs.
- Lines are for players: short (90 letters at most), plain words, no full stop at the end, no em-dashes, and they don't start with Added, Improved or Fixed.
- "date" is the release day.

## Checks
- `npm run check`: types (tsc) and quick tests (vitest). Run it before every push.
- `npm run build`: the checks, then the build. Cloudflare runs this, so a failing check stops a broken deploy.
- `npm run screens`: screenshots in Chrome at phone and computer sizes, at midday, sunset and night, plus any page errors. Run it when the look changes and look at them. `-- --play=1` also makes a person and plays (it runs the server on this computer).
- `npm run budget`: how much the game draws a frame at each setting, from the costliest views (home, in the forest, the forest edge, a fallen log). Fails if any is over its budget (docs/design/world-look.md, Keeping it smooth). Run it before pushing anything that adds to the world.
- `npm run server`: the server on this computer (port 8787); `npm run dev` then plays against it. `npm run server-check` checks the server end to end, `node tools/together.mjs` checks two players and linking in Chrome.
- Add a check when adding a feature.

## Testing on the links
- `?time=12:00` (any 24-hour time): the world at that time today on the world clock. Players always see the real time.
- `?quality=low|medium|high`: a graphics setting just for that visit.
- `?gl=webgpu`: draw with WebGPU where the browser has it (the default is WebGL 2 for now, see docs/design/world-look.md).
- `?lineup=1`: a row of different people in front of the camera on the home screen, for checking how people look. `?lineup=move` has two of them walking and running on the spot, `?lineup=far` shows the simpler far-away bodies, `?lineup=faces` is a close look at faces.
- `?lineup=walk`: one person walking and one running back and forth, side on. `&follow=walk` or `&follow=run` keeps the camera beside one (`&near=1` closer, `&front=1` from in front), `&nograss=1` hides the grass to see feet, and `&film=1` only moves people on when `window.__nlFilm(seconds)` is called, for frame-by-frame screenshots.
- `?look=pond`: the home screen's camera stands at the pond's edge. `?look=forest` stands in the forest, `?look=edge` in the meadow looking at the forest's edge, `?look=floor` by a fallen log, and `?look=at&from=x,z&to=x,z` anywhere you like.
- `?fps=1`: frames a second, sharpness, draws and triangles in the corner.
- The lineup and look views live in src/world/checks.ts, so they stay out of the game's own code.

## Keeping it smooth
- Smooth beats pretty. What's drawn each frame must depend only on what's near you (docs/design/world-look.md, Keeping it smooth).
- When something new goes in the world: draw it only near you, give it a cheaper far form if it's seen from far, put its distances in src/world/quality.ts, and run `npm run budget`.
- `?server=<address>`: play against another server.
- Join them with &, like `?time=05:00&gl=webgpu`.
