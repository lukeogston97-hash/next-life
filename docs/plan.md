# Next Life: the plan

## The idea
A realistic online survival world that is also a social experiment. Everyone shares one world, and everything stays as players leave it. You live as one person, in real time. You'll probably die alone. Then you start a new person in the world the people before you left behind.

## Pillars
Every decision gets checked against these.
- Persistent: nothing resets. A cut tree is gone until someone plants a new one, and that takes real years.
- Real time: one world clock. Day and night, seasons, growing, hunger, thirst, health, energy and ageing all run in real time.
- Realistic: how it looks, and how crafting, building, farming and the body work.
- A social experiment: what people do with one shared world is the game.
- Anywhere: plays in a browser on phones and computers.
- Built to last: years of updates, so everything is made to be easy to change.

## Decided
- Name: Next Life (Luke, 5 Dec 2026, in the style of Second Life).
- World: one made-up, realistic world. It starts about 100 m x 100 m and gets bigger later. New land opening as it grows also keeps wild land for newcomers.
- One person per player. When your person dies you make a new one in the same world.
- No hurting or stealing between players for now (Luke doesn't think players should be able to kill each other).
- Real time for nature too: a planted tree takes years and crops take months (Luke: "that's the play of the game").
- Tech: TypeScript, Vite, three.js (WebGPU, falling back to WebGL 2), Preact for menus. Cloudflare Pages hosts the test and release links. The server comes later on Cloudflare Workers and Durable Objects, with the world saved in map squares that only store what players changed.
- Home screen (first build): docs/design/home-screen.md.

## Not decided yet
- Controls. Luke is leaning towards WASD and mouse on a computer, a joystick on a phone, maybe first person, with tapping kept so almost anything can be looked at and used. Settle it by trying a test patch on a phone and a computer.
- What kind of land (Top End bush, forest, grassland...).
- What a new person starts with, and where.
- Death: what's left behind (the body, belongings).
- Age rating (no fighting can keep it 13+).

## Learned from Pocket Life
- Content lives in data files, so adding things stays cheap.
- The server decides everything. The game never gets the last word.
- Test link first, release when Luke says. Saved data has a format number and upgrade steps.
- An admin mode that grows with the game.
- The task list keeps going while the player is away.

## Rough order
1. Home screen with the live world (v0.0.1)
2. Walk around a 100 m test patch on a phone and a computer, and settle the controls
3. Online: one shared world where people see each other (the server, saving in map squares)
4. Your person: making one, needs in real time, dying and starting again
5. Gathering, crafting and building, realistically
