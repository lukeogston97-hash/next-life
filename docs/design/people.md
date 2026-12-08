# People: making a person and how they look and move

Built overnight 5 to 6 Dec 2026 (v0.0.1 test 3), from Luke's brief: "player creation male, female, age, height, weight, hair, colour. Just a couple hair styles, player will only have caveman style coverings."

## Decided
- The look (Luke, 8 Dec 2026): Next Life's own chunky, rounded people, to match the bright, stylised world: big heads, round bodies, short arms and legs, and simple, friendly faces. Prison Architect 2 guided the feel; the characters are our own.
- Clothes (Luke, 8 Dec 2026): simple modern clothes, a T-shirt, shorts or long pants, and shoes. This also settled the start: modern people arriving on empty land (not the stone age). Before 8 Dec people were realistic (MakeHuman) in caveman hides.
- A new person chooses: male or female, age, height, weight, hair style, hair colour and skin colour (Luke, 5 Dec 2026). Ages 18 to 80 (Luke, 6 Dec 2026).
- It has to stay smooth on phones.
- Words: Claude's call, plain and on brand, icons where possible (all in content/words.json).

## Names (Luke, 6 Dec 2026)
- Every person is given a name when made. Begin waits until there is one. The field sits between Back and Begin, so it's always in sight, even on a phone.
- Up to 20 characters: letters from any language, spaces, hyphens and apostrophes (content/people.json, name). The game tidies a name as it's typed and the server checks it with the same rules (src/sim/people.ts, tidyName and checkName).
- Others see your name over your head when they're within 10 m (showWithin), fading over the last 2 m. You don't see your own.
- The name also shows when your person dies.
- Still to look at: names aren't checked for rude words yet (needed before the release link goes public, with moderation and reporting).

## The choices (content/people.json)
- Sex, age (18 to 80), height in cm (the adult range; the file also keeps a teen range, used only if ages under 18 come back), weight in kg (from a body mass index range of 16 to 38, so it always suits the height).
- Hair: Short, Long, Ponytail. Hair colours: 9 natural colours. Skin: 8 tones, light to dark. Each has its colour in the file.
- Eye colour isn't chosen: the server picks one when the person is made, in realistic shares. Each has a colour in the file, for the iris.
- Clothes aren't chosen yet: each person's shirt, shorts or pants and shoe colours are picked from the lists in the file (clothes) from their look, so they stay the same as long as the look does. Choosing clothes on the creation screen could come later (it needs new words, so ask Luke).
- Add or change any of these in content/people.json. The server checks every new person against the same file (src/sim/people.ts), so the game and server always agree.
- People age in real time from the age chosen (src/sim/people.ts, ageNow).

## How they're made (src/world/people/person.ts)
- Everything is made in code from the look, so a look is all that travels. No textures or models.
- About three heads tall: a big round head (its radius about a fifth of the height), a soft, bean-shaped body a little wider low down (narrower at the waist for women), short round arms with round hands, short sturdy legs and rounded shoes. Weight makes the body and limbs rounder; from 55 people lean forward a little, more as they age. The height is the one chosen (bodyPlan).
- The face: white eyes with a coloured iris, a dark pupil and a highlight, eyebrows in the hair colour, a small nose, a small smile and ears. Women have a flick of lashes at the outer corners.
- Hair: a cap over the top and back with soft clumps on top for volume, a fringe swept to one side and sideburns; long hair falls down the back with a lock each side of the face; a ponytail has a band and a tail.
- Clothes are separate pieces, so their edges are crisp: the shirt and the bottoms are two halves of the body, sleeves and shorts sit over the arms and legs.
- One mesh per person, about 6,000 triangles, coloured in its shape, on a small skeleton: hips, body, head, eyes, arms, legs and shoes. One material for everyone.
- Movement, worked out in code each frame: short legs take quick steps (a stride to suit the speed), arms swing against the legs, the hips drop as the legs spread so a foot stays on the ground (a bouncy waddle), the body sways and twists a little, shoes stay flat and the swinging foot lifts, toe up. Standing: breathing, arms swaying a little, looking about now and then, and blinking every few seconds. tests/body.test.ts checks heights, eyes, feet on the ground and a foot on the ground while walking.
- Checking: ?lineup=1 shows five different people, ?lineup=faces a close look, ?lineup=walk walking and running side on (docs/working.md).

## On screen
- Creation screen: the person stands in the meadow with the big tree behind them and the choices beside them (computer) or below them (phone). Drag to turn them. Back goes home, Begin makes the person.
- You see your person from behind and above, in third person only (docs/design/playing.md).
- Other people are drawn the same way: the nearest 8 (Low), 12 (Medium) or 24 (High) at once, casting shadows only on High (src/world/quality.ts, src/world/others.ts). They're cheap enough to draw in full at any distance.

## Still to look at
- Choosing clothes, more hair styles, beards and glasses.
- Sitting, lying down, swimming and working animations.
