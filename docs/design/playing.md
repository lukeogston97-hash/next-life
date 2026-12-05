# Playing

The first playable test, 5 Dec 2026, then your own person, needs and other people overnight into 6 Dec (test 3).

## Decided (Luke, 5 Dec 2026)
- Both first and third person, switched with a button (or V). You start in third person so you see your person (docs/design/people.md).
- Computer: W A S D to walk, mouse to look (click the world to capture the mouse, Escape lets it go), Shift to run.
- Phone: a joystick wherever the left thumb lands, drag on the right half to look. Pushing the joystick right out runs.
- Walk the 100 m world, bump into trees and rocks, stop at the edge and at deep water, Menu goes back to the home screen (your person stays in the world).
- Needs show as four rings top left (docs/design/needs.md). Other people are shown live (docs/design/online.md).

## How it works now
- Speeds: walking 1.4 m/s, running 3.6 m/s (real human pace). Eyes at 1.62 m.
- Tree trunks and the bigger rocks block you and you slide round them. Bushes and small stones don't.
- The world's edge is a soft stop half a metre inside the 100 m square.
- A new person starts at a random spot in the meadow round the pond, facing it (content/world.json, spawn).
- The walking rules are plain TypeScript in src/sim/walk.ts, so the server can share them later.
- Controls: src/ui/controls.ts. The screen: src/ui/Play.tsx. You and the cameras: src/world/player.ts. Bodies: src/world/people/.

## Still to settle
- Whether the controls feel right on a real phone and computer (Luke to try).
- Tapping to look at and use things comes later, with items.
