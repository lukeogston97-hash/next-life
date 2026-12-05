# How we work: links, versions, checks

## The two links
- One Cloudflare Pages site holds both copies of the game, like Pocket Life: the release copy at the root and the test copy at /test/. The Pages project's name sets the address (Luke asked for nextlife.pages.dev; if that name is taken Cloudflare adds letters, so check the address it gives).
- Everything goes on `main`. Every push rebuilds the site (`npm run build`, output `dist`): the test copy is built fresh from the latest code into /test/, and the release copy is whatever is saved in release/.
- Release, only when Luke says ("release", "publish"): `npm run release` builds the game into release/ (shown without "test"), then commit and push. Each release is its own commit, so going back is reverting it.
- site/ holds files for the site's root: _headers (hashed files kept for good, everything else checked every visit) and robots.txt (keeps /test/ out of search results).
- Until the first release, release/ is a holding page with the wordmark.
- The older next-life Worker on workers.dev builds the same thing from main (https://next-life.misty-glade-6e8e.workers.dev and /test/ there), and can be deleted once the Pages site works.

## Versions
- Major.Minor.Patch in content/version.json, shown on the home screen like "v0.0.1 (test 1)".
- Major: 1.0.0 is the full game. Stay on 0.x until then.
- Minor: a big new stage. Only Luke decides when.
- Patch: once per release.
- Test builds: only "build" goes up. After a release the next round starts on the next patch at build 1.

## What's new
- content/whats-new.json: one entry per version, newest first. Test builds add their lines to the same entry.
- Lines go in "added" (+, new things), "improved" (~, changes to what's there) and "fixed" (−, bug fixes). Only the lists an entry needs.
- Lines are for players: short (90 letters at most), plain words, no full stop at the end, no em-dashes, and they don't start with Added, Improved or Fixed.
- "date" is the release day.

## Checks
- `npm run check`: types (tsc) and quick tests (vitest). Run it before every push.
- `npm run build`: the checks, then the build. Cloudflare runs this, so a failing check stops a broken deploy.
- `npm run screens`: screenshots in Chrome at phone and computer sizes, at midday, sunset and night, plus any page errors. Run it when the look changes and look at them.
- Add a check when adding a feature.

## Testing on the links
- `?time=12:00` (any 24-hour time): the world at that time today on the world clock. Players always see the real time.
- `?quality=low|medium|high`: a graphics setting just for that visit.
- `?gl=webgpu`: draw with WebGPU where the browser has it (the default is WebGL 2 for now, see docs/design/world-look.md).
- Join them with &, like `?time=05:00&gl=webgpu`.
