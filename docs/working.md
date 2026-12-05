# How we work: links, versions, checks

## The two links
- Cloudflare hosts the game as a Worker called next-life that serves the built files (wrangler.jsonc). Workers Builds runs `npm run build` (output `dist`) on every push.
- `test` branch: the test link, https://test-next-life.misty-glade-6e8e.workers.dev (a Worker Preview for the branch). Every change goes here first and Luke tries it. Preview builds have to be on in the Worker's Settings > Build > Branch control.
- `main` branch: the release link, https://next-life.misty-glade-6e8e.workers.dev. Only when Luke says release: merge `test` into `main` and push.
- Each release is a merge commit, so going back is reverting it (or a rollback in the Cloudflare dashboard).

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
