# People: making a person and how they look and move

Built overnight 5 to 6 Dec 2026 (v0.0.1 test 3), from Luke's brief: "player creation male, female, age, height, weight, hair, colour. Just a couple hair styles, player will only have caveman style coverings."

## Decided (Luke, 5 Dec 2026)
- A new person chooses: male or female, age, height, weight, hair style, hair colour and skin colour.
- Ages 18 to 80 (Luke, 6 Dec 2026: 18+; it was 13 to 80).
- A couple of hair styles. Coverings are caveman style only: hide, nothing else.
- Realistic, not low poly, and it has to stay smooth on phones.
- Words: Claude's call, plain and on brand, icons where possible (all in content/words.json).

## Names (Luke, 6 Dec 2026)
- Every person is given a name when made. Begin waits until there is one. The field sits between Back and Begin, so it's always in sight, even on a phone.
- Up to 20 characters: letters from any language, spaces, hyphens and apostrophes (content/people.json, name). The game tidies a name as it's typed and the server checks it with the same rules (src/sim/people.ts, tidyName and checkName).
- Others see your name over your head when they're within 10 m (showWithin), fading over the last 2 m. You don't see your own.
- The name also shows when your person dies.
- Still to look at: names aren't checked for rude words yet (needed before the release link goes public, with moderation and reporting).

## The choices (content/people.json)
- Sex, age (18 to 80), height in cm (the adult range; the file also keeps a teen range, used only if ages under 18 come back), weight in kg (from a body mass index range of 16 to 38, so it always suits the height).
- Hair: Short, Long, Ponytail. Hair colours: 9 natural colours. Skin: 8 tones, light to dark.
- Eye colour isn't chosen: the server picks one when the person is made, in realistic shares.
- Add or change any of these in content/people.json. The server checks every new person against the same file (src/sim/people.ts), so the game and server always agree.
- People age in real time from the age chosen (src/sim/people.ts, ageNow).

## How they're made
- The body is MakeHuman's (CC0): one base mesh shaped by MakeHuman's own body shapes for sex, age and weight, then sized to the exact height. tools/people/build.py turns the MakeHuman data into public/assets/people/people.nlp (about 1.5 MB, loaded once); src/world/people/shape.ts does the shaping on the device. The three race shapes are averaged, so faces are neutral; skin colour comes only from the skin choice.
- Skin: MakeHuman's skin textures (young, middle aged, old; light, medium, dark; male, female), tinted to the exact tone chosen.
- Hair, eyebrows, eyelashes and eyes are MakeHuman's, fitted to each body. Hair textures are grey so any colour works.
- Coverings: a hide skirt for everyone, and a hide band round the chest for women and girls. They're cut from MakeHuman's own clothing helpers, so they fit every body shape, with a rough cut edge. The hide texture is made by the build script.
- Skeleton: MakeHuman's game engine skeleton (53 bones).
- Movement (src/world/people/motion.ts): standing (breathing, small shifts and glances) and walking, worked out in code each frame rather than recorded, so it fits every body and costs almost nothing. Running is still in it (RUN at the top of the file, seen in ?lineup=walk) but people only walk since 6 Dec 2026. The numbers to change are WALK and RUN at the top of that file.
- Feet (6 Dec 2026, Luke: the walk looked clunky): each foot is planted on the ground while it takes the weight and doesn't slide, rolls from heel to toe and pushes off over the toe tips, then lifts and swings through to land. The knees bend to reach the feet (two-bone IK) and the hips ride as high as the legs allow, and the body rises and falls on a smooth wave, about 4 cm a step walking and 2.5 cm running (following the legs' limit exactly made it drop sharply at each heel strike, which looked like hopping: Luke, 6 Dec). Feet sit on slopes, on the ground as it's drawn (src/world/terrain.ts, drawnGround), which can be several cm off the land's smooth heights between the mesh's points: standing on the smooth heights made feet sink in. Feet go by where the person really is in the world: your own person is inside the player, and reading the ground at its place inside that (the middle of the world) sank your feet up to the shins (Luke, 6 Dec). Steps get shorter and slower when going slowly. tests/motion.test.ts checks feet don't slide and legs never overstretch, for short and tall bodies.
- Arms and hands (6 Dec 2026, Luke: "it's the hands and arms in the walking"): arms hang at the sides and swing against the legs a moment behind them, elbows bending more on the forward swing. Hands are relaxed: fingers gently curled (more towards the little finger), the thumb resting by the first finger, closing to a loose fist when running. The ways fingers bend are worked out from each hand's knuckles, as the model's hands hang forward with the palms in.
- Checking movement: ?lineup=walk shows one walking and one running side on; add &follow=walk (or run), &near=1, &front=1, &nograss=1, and &film=1 to step frame by frame (docs/working.md).

## On screen
- Creation screen: the person stands in the meadow south of the pond with the choices beside them (computer) or below them (phone). Drag to turn them. Back goes home, Begin makes the person.
- You see your person from behind and above, in third person only (docs/design/playing.md).
- Other people are drawn the same way: the nearest 8 (Low), 12 (Medium) or 24 (High) at once, casting shadows only on High (src/world/quality.ts, src/world/others.ts). Past 22 m they switch to MakeHuman's simpler 1,600-point body without eyes, brows and lashes, about a tenth of the drawing.

## Still to look at
- Faces are MakeHuman's average: fine from a little way off, plain up close.
- More hair styles, beards, and coverings people make themselves come with crafting.
- Recorded movement (CMU motion capture is free to use) could still be blended in later for idle moments and gestures.
- Swimming and sitting or lying down.
