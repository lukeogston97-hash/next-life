# Next Life: the plan

**The foundation is Luke's vision document, docs/vision.md (5 Dec 2026): read it before any significant decision.** This file keeps the decisions made since, and where a decision here differs from the vision document, this file wins.

## Back on 8 Dec 2026: a new direction, still being worked out
Luke archived Next Life on 6 Dec to work only on Pocket Life, then on 8 Dec paused Pocket Life and brought Next Life back, building on this project (Luke's pick). What he's said so far (not all decided):
- A browser-based social experiment where people live their next life and can do anything: work a job, build a business, rent an apartment, build a house. Players really build the game over the years. It must be 24/7 online and persistent.
- He likes the idea of just seeing what players create, with no restrictions, and a mix of The Sims, RuneScape, Minecraft, One Hour One Life, Pocket Life, SEED and GTA.
- Modern people in simple modern clothes (Luke, 8 Dec 2026; not the stone age).
- A small town that Luke adds to himself as more players join (Luke, 8 Dec 2026, after first wanting no town and then a blank world). For now it's just a road through the clearing; the pond went. What else the town has comes later, when Luke says.
- Look: decided, bright and stylised 3D (below, and docs/design/world-look.md).

## The idea (5 Dec 2026)
A realistic online survival world that is also a social experiment. Everyone shares one world, and everything stays as players leave it. You live as one person, in real time. You'll probably die alone. Then you start a new person in the world the people before you left behind.

## Pillars
Every decision gets checked against these (more in docs/vision.md).
- Persistent: what players do stays. A cut tree is gone until someone plants a new one, and that takes real years. (One exception: everything is reset once, at the 1.0 release.)
- Real time: one world clock, 1:1. Day and night, seasons, growing, hunger, thirst, health, energy and ageing all run in real time.
- Realistic but approachable: how crafting, building, farming and the body work. How it looks: bright and stylised since 8 Dec 2026 (it was realistic before).
- A social experiment: what people do with one shared world is the game.
- Anywhere: plays in a browser on phones and computers.
- Build for the future, develop for the present: strong foundations, no building for problems that don't exist yet.

## Decided
- Name: Next Life (Luke, 5 Dec 2026, in the style of Second Life).
- World: one made-up, realistic world. It starts about 100 m x 100 m and gets bigger later. New land opening as it grows also keeps wild land for newcomers.
- Climate: temperate, with four seasons (spring, summer, autumn, winter) (Luke, 5 Dec 2026).
- Clock: Darwin time for now; probably UTC at the full release (Luke, 5 Dec 2026). Note: the sky also follows Darwin's latitude, which is tropical. Four seasons will need the sun's yearly path of a temperate place; decide how when seasons are built.
- One person per player. Death is permanent: when your person dies you make a new one in the same world. No inheritance, family or succession without discussing it first.
- While you're away (offline), your person keeps living and playing, and can die then: fully real, starving, getting sick or having accidents (Luke, 5 Dec 2026).
- No stealing (Luke, 5 Dec 2026, after the vision document listed it) and no player-versus-player killing.
- A full reset at the 1.0 release: all players and all world data (Luke, 5 Dec 2026). Before that, the world can be reset when needed.
- Graphics: do the best we can, but it must load and run smoothly, always. Smooth beats pretty (Luke, 5 Dec 2026).
- Camera: third person only, following your person like Pocket Life's (Luke, 6 Dec 2026: first person dropped; the vision document had both): docs/design/playing.md.
- Real time for nature too: a planted tree takes years and crops take months (Luke: "that's the play of the game").
- Monetisation: not decided. Build nothing for it until it's agreed, and never pay-to-win.
- Tech: TypeScript, Vite, three.js (WebGPU, falling back to WebGL 2), Preact for menus. Cloudflare Pages hosts the release and test links (docs/working.md). The server is a Cloudflare Worker with a Durable Object per world (docs/design/online.md). When players can change the world, it will be saved in map squares that only store what they changed.
- Home screen (first build): docs/design/home-screen.md. Brand: docs/design/brand.md.
- The look (Luke, 8 Dec 2026): bright, stylised 3D, after he shared Prison Architect 2 screenshots (full realistic 3D felt like too much; he wondered about isometric pixel art, and liked Pocket Life's low poly but wasn't sure it had enough detail). Everything in the world is made in code, with its colours in content/world.json. Prison Architect 2 guides the feel only: Next Life keeps its own shapes and characters. Shorter, chunkier trees. docs/design/world-look.md.
- Main menu (Luke, 8 Dec 2026): keep the white NEXT LIFE name, a bit thicker; the new bright 3D world behind it. docs/design/home-screen.md.
- People (Luke, 8 Dec 2026): Next Life's own chunky, rounded people (big heads, round bodies, short arms and legs, friendly faces) in simple modern clothes. docs/design/people.md.
- Your person (Luke, 5 Dec 2026): male or female, ages 18 to 80 (18+ from 6 Dec 2026), height, weight, a couple of hair styles, hair and skin colour. (Realistic, in caveman hides, until 8 Dec 2026: now chunky and stylised in modern clothes.) docs/design/people.md.
- Needs (Luke, 5 Dec 2026): health, hunger, thirst and energy start at 100% and drop in real time; people can die; nothing refills them yet; while you're away your person stays awake where you left them (may change). Four minimal rings. docs/design/needs.md.
- Online (Luke, 5 Dec 2026): the server is the next-life Cloudflare Worker with a Durable Object per world; your person stays in the world offline; players see each other live; devices link with a short code. docs/design/online.md.
- Names (Luke, 6 Dec 2026): every person has one, shown over their head to people within 10 m. docs/design/people.md.
- Words players see: Claude's call, plain and on brand, icons where possible, all in content/words.json (Luke, 5 Dec 2026).
- The world: a road through the middle of the clearing (8 Dec 2026; it was a pond with shore stones and reeds from 5 Dec), more kinds of tree (birch, pine) and wildflowers. docs/design/world-look.md.

## Not decided yet
- Controls: tap to walk on a phone and a computer, like Pocket Life, with a tap menu for things (Inspect, Walk here); walking only, no running (Luke, 6 Dec 2026): docs/design/playing.md. Using things comes later, from that menu.
- Whether players can take apart or damage what other people built, and how property is protected while ownership is left to players (the vision: ownership comes from communities and agreements).
- What a new person starts with (they start with nothing for now, at a random spot in the clearing).
- What's left behind when someone dies (the body, belongings). For now a dead person simply goes from the world.
- Age rating, chat, moderation and reporting (needed before it goes public).

## Learned from Pocket Life
- Content lives in data files, so adding things stays cheap.
- The server decides everything. The game never gets the last word.
- Test link first, release when Luke says. Saved data has a format number and upgrade steps.
- An admin mode that grows with the game.
- The task list keeps going while the player is away.

## Rough order
1. Home screen with the live world (v0.0.1)
2. Walk around a 100 m test patch on a phone and a computer, and settle the controls (test build up, Dec 2026)
3. Online: one shared world where people see each other (the server, saving in map squares) (first part built, Dec 2026)
4. Your person: making one, needs in real time, dying and starting again (built, Dec 2026)
5. Gathering, crafting and building, realistically

Future tasks say what to build next. Nothing in docs/vision.md is a request to build it now.
