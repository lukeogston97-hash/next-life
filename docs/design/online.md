# Online: the server, saving, devices and seeing each other

Built 5 to 6 Dec 2026 (v0.0.1 test 3).

## Decided (Luke, 5 Dec 2026)
- The server runs on the free next-life Worker in Luke's Cloudflare account: https://next-life.misty-glade-6e8e.workers.dev
- Your person stays in the world when you're offline and keeps living there.
- Link another device with a code: one device shows a short code, the other types it. No email or password.
- Players see each other live.

## How it's built
- server/index.ts: a Cloudflare Worker. It hands requests to the right world.
- server/world.ts: one Durable Object per world, with its own SQLite database: "test" for the test link and "release" for the release link, so testing never touches the real world.
- Cloudflare's Workers Builds deploys it from main on every push, using wrangler.jsonc. Nothing to do in the Cloudflare dashboard. The free plan is plenty while testing (about 100,000 requests a day); a busy world will want the $5 a month plan.
- src/net/client.ts is the game's side. content/server.json holds the server's address.
- The rules both sides share are plain TypeScript in src/sim (needs, people, land, layout, spawn, walking, and the messages in protocol.ts).

## Players and devices
- A player is anonymous. Each device keeps a random key (in the browser's storage) and the server keeps only a hash of it.
- Linking: Settings, "Your person on other devices". Show a code on one device (8 letters and numbers, works once, for 10 minutes) and type it on the other. That device then plays the same person. Wrong codes are limited per address.
- One device plays a person at a time: the newest one takes over and the other is told, with a button to play there instead.
- If a browser's storage is cleared on every device, that player can't get back to their person (it keeps living in the world without them). Safari clears storage for sites not opened in 7 days, so playing at least weekly (or adding the game to the home screen) keeps it. A saved backup code could come later.

## Saving
- The database's tables are made and upgraded in steps (server/db.ts). Each change is a new step at the end, never an edit to an old one, so saved worlds always upgrade in order.
- Saved per person: their name, their look, when they were made, where they are, their needs and what they're doing, and when and of what they died. Positions are saved every few seconds while moving and whenever they stop.
- Everything is reset once, at 1.0. Before that a world can be reset any time: raise its number in content/server.json (resets) and push. The server empties that world (every player, device, person and code) the next time it's visited, and anyone playing starts again with a new person. Never lower a number.
- Resets so far: test world, 6 Dec 2026 (Luke: "Remove all old players", when names came in).

## The live connection
- A WebSocket to /v1/<world>/live. The game says hello with its key, then where it is a few times a second while moving (and at once when it starts or stops). The server checks moves (no faster than walking, inside the world, out of deep water), tells everyone else, and counts walking for needs.
- People who are away stand where they were left. Others are drawn a moment behind the newest news, so they move smoothly.
- The server's world sleeps between messages (Durable Object hibernation), which keeps it cheap.

## Checks
- npm run server: the server on this computer (port 8787). The game run with npm run dev uses it.
- npm run server-check: the server end to end (joining, making a person, linking, live play, a restart, and dying, using a test-only time skip).
- node tools/together.mjs: two players in Chrome seeing each other (and each other's names), then a third device linking and taking over.
- Test-only (DEV=1, never on the real server): dev/skip moves time on, dev/place puts your person somewhere.
- npm run screens -- --play=1: screenshots of making a person and playing (tap to walk, then Inspect), with the server running here. The computer plays on Low there: headless Chrome draws High too slowly for a click to count as a tap.

## Still to look at
- The server keeps out impossible moves but doesn't check walking into trees yet.
- Showing only people near you once worlds get big.
- A backup code to get your person back if every device loses its key.
- When the release link gets play, old releases must keep working with a newer server: change messages only by adding to them, or bump PROTOCOL in src/sim/protocol.ts (old games are then told to reload).
