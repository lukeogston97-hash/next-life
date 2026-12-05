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
- Trees and bushes are grown by EZ-Tree from its presets, drawn as instances with our own bark and leaf materials: oak, ash, birch (white bark) and pine, plus three kinds of bush. The first 12 m of forest is oak, ash and birch; further in, pines join them (content/world.json, trees: kinds and zones). Leaves sway and glow a little when looking towards the sun. Far trees are simpler.
- Rocks are three scanned-style rocks, partly sunk into the ground, and flatter stones along the pond's edge, some half in the water.

## Quality and devices
- Graphics: Low, Medium, High (src/world/quality.ts): sharpness, shadows, how much grass, how many far trees, how fine the ground is. If frames drop below about 40 a second the game draws a little less sharp (never below 0.75), and goes back up when it can.
- Drawing is three.js's WebGPURenderer running on WebGL 2 for now, as that's the path checked in the screenshots (headless Chrome here can't show a WebGPU canvas). `?gl=webgpu` tries WebGPU. Once Luke has seen it work on his phone and computer, WebGPU can become the default where a browser has it.

## Still to look at
- Real star positions, the Milky Way, weather and seasons. The world is temperate with four seasons (Luke, 5 Dec 2026), but the sky still uses Darwin's latitude, so the sun's yearly path will need a temperate one when seasons come.
- The look should lean to the vision's palette: natural, muted greens and earthy browns (the preview's grass is greener than that). Smooth running comes first.
- Lazy-loading the 3D code behind the loading screen (the page's code is about 300 KB zipped).
