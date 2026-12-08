# Playing

The first playable test, 5 Dec 2026, then your own person, needs and other people overnight into 6 Dec (test 3).

## Decided
- Third person only, and walking only: no first person and no running (Luke, 6 Dec 2026: "no longer doing that"). Was: first and third person switched with V, Shift or a pushed-out joystick to run.
- Controls like Pocket Life, the same on a phone and a computer (Luke, 6 Dec 2026: "tap to walk pc and mobile like pocket life"). Was: W A S D and the mouse, a joystick on a phone.
  - Tap or click the ground: a small menu with Walk here, and a faint ring where you'd go. A quick double tap walks straight there. Tap or click a thing: Inspect and Walk here. Holding a finger down, or the right mouse button, opens the menu too. Pressing anywhere else closes it (and that press does nothing else), as do Escape and a camera key.
  - Walking goes round trees, rocks, logs and deep water (src/sim/paths.ts: half-metre squares, A*, then straightened), to the spot, or a step short of a thing. A new walk replaces the old one (Pocket Life queues them; no task list here yet).
  - The camera (src/world/follow.ts) looks at your person from behind and above and glides after them. Drag turns it round them, pinch or the mouse wheel zooms (2.5 to 30 m), two fingers twisting turn it. On a computer W A S D slide it away to look round (it comes back when your person sets off), Q and E turn it, R and F tilt it, eased as in Pocket Life.
  - The menu is laid out like Pocket Life's tap menu (a small frosted card of choices by the tap, one a row), in Next Life's own type and colours.
- Walk the 100 m world, stop at the edge and at deep water, Menu goes back to the home screen (your person stays in the world).
- Needs show as four rings top left (docs/design/needs.md). Other people are shown live (docs/design/online.md).

## Inspecting (Luke, 6 Dec 2026)
- "Inspect most items, as we will eventually be able to do something with them": trees, bushes, ferns, fallen logs, sticks, rocks, boulders, pebbles, and the ground (grass, dirt, the road). The pond, reeds and mud went with the pond on 8 Dec 2026. Young firs are firs. Tapping the forest floor shows nothing (Luke, 6 Dec 2026): it's known as 'litter' inside the game, with no name in words.json.
- Tap a thing (or click it on a computer) and its menu comes up by it, like Pocket Life's (Luke, 6 Dec 2026). Inspect says what it is (content/words.json, things): trees by kind, like "Birch tree" (Luke's example), shown over the thing for a few seconds. Later the menu is where doing things with them will go.
- Only within reach, as in life (Luke, 6 Dec 2026: "must be realistically close enough to inspect"): within 2.5 m of your eyes (content/world.json, inspect.reach). Further off, Inspect walks your person over first, then says (as Pocket Life's tasks walk over first). What's tapped is found from simple shapes round each thing (src/sim/things.ts: a trunk and a crown for a tree, a squashed ball for a rock or a fern, a rod with round ends for a log), not the drawn shapes, so it costs nothing until you tap. Each tree kind says what it is (thing) and its crown's shape (crown) in content/world.json.

## How it works now
- Speed: walking 1.4 m/s (real human pace). Eyes at 1.62 m.
- Tree trunks, the bigger rocks and fallen logs block you and you slide round them. Bushes, ferns and small stones don't.
- The world's edge is a soft stop half a metre inside the 100 m square.
- A new person starts at a random spot in the clearing, facing its middle (content/world.json, spawn).
- The walking rules are plain TypeScript in src/sim/walk.ts, so the server can share them later.
- Controls: src/ui/controls.ts. The screen and its menu: src/ui/Play.tsx. You: src/world/player.ts. The camera: src/world/follow.ts. Bodies: src/world/people/.

## Still to settle
- Whether the controls feel right on a real phone and computer (Luke to try).
- Using things (chopping, drinking, gathering) comes later, starting from what inspecting finds.
