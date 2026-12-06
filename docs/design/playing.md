# Playing

The first playable test, 5 Dec 2026, then your own person, needs and other people overnight into 6 Dec (test 3).

## Decided (Luke, 5 Dec 2026)
- Both first and third person, switched with a button (or V). You start in third person so you see your person (docs/design/people.md).
- Computer: W A S D to walk, mouse to look (click the world to capture the mouse, Escape lets it go), Shift to run, click to inspect.
- Phone: a joystick wherever the left thumb lands, drag on the right half to look, tap to inspect. Pushing the joystick right out runs.
- Walk the 100 m world, bump into trees and rocks, stop at the edge and at deep water, Menu goes back to the home screen (your person stays in the world).
- Needs show as four rings top left (docs/design/needs.md). Other people are shown live (docs/design/online.md).

## Inspecting (Luke, 6 Dec 2026)
- "Inspect most items, as we will eventually be able to do something with them": trees, bushes, ferns, fallen logs, sticks, rocks, boulders, pebbles, the pond, and the ground (grass, reeds, mud, dirt). Young firs are firs. Tapping the forest floor shows nothing (Luke, 6 Dec 2026): it's known as 'litter' inside the game, with no name in words.json.
- Tap a thing (or click it on a computer) and a small menu comes up by it (Luke, 6 Dec 2026). For now it has one choice, Inspect, which says what it is (content/words.json, things): trees by kind, like "Birch tree" (Luke's example). The name shows where the menu was, then fades. Tapping elsewhere, Escape or a few seconds' wait closes the menu. On a computer the menu lets the mouse go so you can click it; clicking the world takes the mouse back. Later the menu is where doing things with them will go.
- Phone: a quick tap on the thing (a touch that hardly moves). Computer: look at it and click. While the world has the mouse a small dot shows where you're aiming: the middle of the screen in first person, above your head in third person. Where a browser can't hand over the mouse, a plain click inspects what's under it.
- Only within reach, as in life (Luke, 6 Dec 2026: "must be realistically close enough to inspect"): the spot you tap or aim at must be within 2.5 m of your eyes (content/world.json, inspect.reach). Anything further shows nothing. What's looked at is found from simple shapes round each thing (src/sim/things.ts: a trunk and a crown for a tree, a squashed ball for a rock or a fern, a rod with round ends for a log), not the drawn shapes, so it costs nothing until you tap. Each tree kind says what it is (thing) and its crown's shape (crown) in content/world.json.

## Your body (6 Dec 2026)
- In first person you see your own body (Luke asked): look down and there are your chest, arms, legs and feet. Only the head isn't drawn (everything above the chin, close round it), and it still casts its shadow (src/world/people/person.ts, setSeenFromInside). Looking down, the eyes come forward and a little down as the head tips, so you see over your chest as you would.
- Standing still in first person, your body turns to where you look once that's well round to one side.

## How it works now
- Speeds: walking 1.4 m/s, running 3.6 m/s (real human pace). Eyes at 1.62 m.
- Tree trunks, the bigger rocks and fallen logs block you and you slide round them. Bushes, ferns and small stones don't.
- The world's edge is a soft stop half a metre inside the 100 m square.
- A new person starts at a random spot in the meadow round the pond, facing it (content/world.json, spawn).
- The walking rules are plain TypeScript in src/sim/walk.ts, so the server can share them later.
- Controls: src/ui/controls.ts. The screen: src/ui/Play.tsx. You and the cameras: src/world/player.ts. Bodies: src/world/people/.

## Still to settle
- Whether the controls feel right on a real phone and computer (Luke to try).
- Using things (chopping, drinking, gathering) comes later, starting from what inspecting finds.
