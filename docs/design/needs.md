# Needs: health, hunger, thirst and energy

Built 5 to 6 Dec 2026 (v0.0.1 test 3).

## Decided (Luke, 5 Dec 2026)
- All four start at 100% and drop ("lose or use") in real time.
- People can die. Death is permanent: a new life is a new person.
- Nothing refills them yet: no drinking or sleeping until a later build.
- While you're away your person stays awake, standing where you left them, so their needs keep dropping and they can die. This might change later.
- Shown as four simple, minimal rings with an icon each (heart, fork and knife, drop, bolt). A full ring is full.

## How the rings look (src/ui/Needs.tsx, .need in src/ui/style.css)
- Top left, lined up with the buttons top right. Each ring sits on the same light shade as those buttons, so it reads against a bright sky.
- The ring goes clockwise from the top. An empty need shows no ring, just the faint track.
- At 20% or less the ring and icon turn soft red (#f0896c).

## The numbers (content/needs.json)
| Need | Standing | Walking | When empty |
| --- | --- | --- | --- |
| Hunger | 0.2 an hour (empty in about 3 weeks) | 0.3 | health drops 0.42 an hour (about 10 days) |
| Thirst | 1.67 an hour (empty in about 2.5 days) | 2.4 | health drops 8.3 an hour (about 12 hours) |
| Energy | 5.5 an hour (empty in about 18 hours) | 7.5 | health drops 0.85 an hour |

- Health only drops while something is empty. Someone left standing dies of thirst in a little under 3 days.
- Change the numbers in content/needs.json: the server and the game both read it.

## How it works
- The server decides (src/sim/needs.ts, shared with the game). It keeps each person's needs and what they're doing (standing or walking: no running since 6 Dec 2026) since a moment in time, and works needs out exactly from that, with no ticking.
- The server works out when each person will die and sets a wake-up (a Durable Object alarm) for the first one, so people die at the right moment even when nobody is playing.
- The game shows the rings from the server's numbers, run on with what you're doing, and the server corrects them whenever what you're doing changes.
- When your person dies you see what they died of and how long they lived, then Next life.

## Still to look at
- Drinking, sleeping and food: the first ways to refill (the pond went on 8 Dec 2026, so water will need another source).
- What a person does while you're away (sleeping, perhaps).
- Injuries, illness and temperature, which would move health on their own.
