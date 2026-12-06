# How the world looks (the live world behind the home screen)

First built 5 Dec 2026 (v0.0.1). Luke asked for all of it in the first build, extras included.

## The land and what's on it
- A meadow clearing with a pond in the middle and the big lone oak on its bank (Luke asked for "maybe a pond/lake in the center", 5 Dec 2026), an uneven forest edge about 34 m out, and forest beyond. The world players walk in is 100 m x 100 m (src/sim/land.ts, WORLD_HALF); land is drawn out to 130 m each way, rising into low hills, so the world never ends at a cliff.
- Heights, bare patches and the pond come from src/sim/land.ts; trees, bushes and rocks from seeded layouts (src/sim/layout.ts). The settings are in content/world.json. Same seeds, same world: nothing that exists may ever move. New kinds of thing get a seed of their own.
- The pond: about 17 m across, an uneven edge, 1.6 m deep in the middle with a shallow shelf. You can wade in up to about knee deep (0.45 m); deeper water stops you. Its water reflects the sky and the dark line of trees, shows the muddy bottom in the shallows, and ripples a little (src/world/water.ts). Mud round the edge is darker and wet.
- Nothing tall stands in the ring the camera walks round (CAMERA_RING, 17 to 29 m out).

## Sky and time
- One world clock, Darwin time, the same for everyone (src/sim/clock.ts). Players are never told whose clock it is.
- The sun and moon are where they really are over Darwin right now (suncalc), the moon with its real phase (drawn as a lit sphere, so its shape and the way it faces are right).
- The day sky is the Preetham model with clouds (from three.js's SkyMesh). Added: twilight glow and a blue hour, a dark blue night sky, and stars that turn with the real sidereal time (random stars for now; a real star map could come later).
- The light follows the sky: the sun (warm and low at sunrise and sunset) or the moon is the light that casts shadows, ambient light and the haze take their colours from the sky, and the exposure rises as it gets dark, like eyes adjusting.
- Testing: `?time=HH:MM` on the test link shows today at that world clock time (docs/working.md). 05:00 on 5 Dec 2026 shows the crescent moon.

## Grass, trees, rocks
- Grass blades fill a square round the camera (30 m on High) and thin out with distance. Each blade belongs to a fixed spot in the world, so moving never makes it jump. Wind rolls across it in gusts.
- Grass varies: taller and shorter stretches, lusher and drier patches, wildflowers (white, yellow, purple and pink heads) in patches, and reeds in clumps round the pond, tall and stiff, some with dark seed heads (content/world.json, grass).
- Grass (6 Dec 2026, Luke: too tall, looked fake and thin): short (mostly 10 to 28 cm, content/world.json grass.height) and thin (6 to 12 mm, grass.width), with about 80 to 100 blades a square metre near you. Blades are drawn within about 9 to 15 m (by graphics setting); past that the ground takes on the meadow's colour, so there's no line where the blades stop.
- Trees and bushes are grown by EZ-Tree from its presets, drawn as instances with our own bark and leaf materials: fir, pine, birch (white bark), ash and oak, young firs, plus three kinds of bush (content/world.json, trees: kinds and zones). Leaves sway and glow a little when looking towards the sun.
- Rocks are three scanned-style rocks, partly sunk into the ground, and flatter stones along the pond's edge, some half in the water.

## The forest (6 Dec 2026)
Luke wants it to look like Sons of the Forest: his screenshot (a sunny forest of tall straight firs, crowns starting about halfway up, a light tan floor with patches of grass, lots of big bright ferns, low bushes, young trees, rocks and fallen logs) is the target. Not moodier light.
- Mostly tall firs (about 27 m) and pines, with birch, ash and oak near the clearing. Firs and pines have furrowed grey-brown bark (the oak bark picture, pines a little warmer); needles are a soft olive green (barkTint, barkLight, leafTint and leafLight in content/world.json).
- The floor: light tan dry needles and dirt, patches of moss, and patches of short grass where light gets in. Bare ground in the forest is the same floor, a little darker.
- Light: under the trees by day, eyes adjust and light bounces about, so shade is soft and warm rather than dark, and everything is a little brighter than out in the open; the sky and haze stay as they look from the open (src/world/sky.ts, adapt). It eases over a second or two as you walk in or out.
- Undergrowth: ferns in big patches, bushes and young firs among the trees (trees.undergrowth), fallen logs with moss along the top (logs, src/world/logs.ts), boulders and rocks of all sizes, some in little groups (rocks.forest and rocks.stones), and sticks and pebbles on the floor (sticks, pebbles: src/world/litter.ts). Rocks in the forest grow moss; stones by the water don't. Logs, boulders and the bigger rocks are solid: you walk round them.
- Ferns (6 Dec, Luke: "need to look better"): clumps of 14 to 18 long, narrow fronds, a few young ones standing up in the middle and longer ones arching out round them. The frond picture (tools/plants/fern.py) has clear gaps between its leaflets and is drawn a little sharper than usual, so a fern still looks like a fern a few metres away instead of a flat leaf.

## Keeping it smooth (6 Dec 2026)
Luke worried the forest would get too big to run smoothly. The rule: what's drawn each frame depends only on what's near you, never on how big or thick the world is.
- Trees are drawn three ways: full shapes near you, simpler shapes a little further off, and beyond that a picture of the tree, baked when the world loads and turned to face you (two triangles instead of thousands). Nearest first, only as many trees as fit in each setting's triangle budget get the full and simpler shapes (src/world/quality.ts, nearTriangles and middleTriangles), so a thicker forest never costs more.
- Ferns are drawn within 14 to 26 m, sticks and pebbles within 10 to 26 m, rocks within 35 to 80 m (by setting). Rocks have their full shape and shadow only near you (8 to 24 m); further off, a simpler shape with a fifth of the triangles, made when the world loads (meshoptimizer).
- Budgets a frame, shadows included: Low 450k triangles and 60 draws, Medium (most phones) 1 million and 110, High 3 million and 180. `npm run budget` measures the costliest views and fails if one is over (docs/working.md). On 6 Dec the new forest first measured 4.2 million on Medium; with the pictures and budgets it's 0.5 to 0.9 million, sticks, pebbles and more rocks and ferns included.

## Quality and devices
- Graphics: Low, Medium, High (src/world/quality.ts): sharpness, shadows, how much grass, how many far trees, how far full and simpler trees, ferns and rocks are drawn, how fine the ground is. If frames drop below about 40 a second the game draws a little less sharp (never below 0.75), and goes back up when it can. `?fps=1` shows frames a second, draws and triangles in the corner.
- Drawing is three.js's WebGPURenderer running on WebGL 2 for now, as that's the path checked in the screenshots (headless Chrome here can't show a WebGPU canvas). `?gl=webgpu` tries WebGPU. Once Luke has seen it work on his phone and computer, WebGPU can become the default where a browser has it.

## Still to look at
- Real star positions, the Milky Way, weather and seasons. The world is temperate with four seasons (Luke, 5 Dec 2026), but the sky still uses Darwin's latitude, so the sun's yearly path will need a temperate one when seasons come.
- The look should lean to the vision's palette: natural, muted greens and earthy browns (the preview's grass is greener than that). Smooth running comes first.
- Lazy-loading the 3D code behind the loading screen (the page's code is about 300 KB zipped).
