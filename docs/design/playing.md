# Playing (the walking test)

The first playable test, December 2026. Walking only: no needs, saving or other players yet.

## Decided (Luke, 5 Dec 2026)
- Both first and third person, switched with a button (or V). A plain stand-in body until people are built.
- Computer: W A S D to walk, mouse to look (click the world to capture the mouse, Escape lets it go), Shift to run.
- Phone: a joystick wherever the left thumb lands, drag on the right half to look. Pushing the joystick right out runs.
- Scope: walk the 100 m world, bump into trees and rocks, stop at the edge, Menu goes back to the home screen.

## How it works now
- Speeds: walking 1.4 m/s, running 3.6 m/s (real human pace). Eyes at 1.62 m.
- Tree trunks and the bigger rocks block you and you slide round them. Bushes and small stones don't.
- The world's edge is a soft stop half a metre inside the 100 m square.
- You start out in the meadow, facing the big tree (src/world/layout.ts, START).
- The walking rules are plain TypeScript in src/sim/walk.ts, so the server can share them later.
- Controls: src/ui/controls.ts. The screen: src/ui/Play.tsx. The body and cameras: src/world/body.ts, src/world/player.ts.

## Still to settle
- Whether the controls feel right on a real phone and computer (Luke to try).
- Tapping to look at and use things comes later, with items.
