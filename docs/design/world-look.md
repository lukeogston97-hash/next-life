# How the world looks (the live world behind the home screen)

First built 5 Dec 2026 (v0.0.1). Luke asked for all of it in the first build, extras included.

## The land and what's on it
- A meadow clearing with a big lone oak in the middle, an uneven forest edge about 34 m out, and forest beyond. The world players will walk in is 100 m x 100 m (src/sim/land.ts, WORLD_HALF); land is drawn out to 130 m each way, rising into low hills, so the world never ends at a cliff.
- Heights and bare patches come from seeded noise (src/sim/land.ts) and the trees, bushes and rocks from seeded layouts (src/world/layout.ts). Same seeds, same world: nothing that exists may ever move. New kinds of thing get a seed of their own.
- Nothing tall stands in the ring the camera walks round (CAMERA_RING, 17 to 29 m out).

## Sky and time
- One world clock, Darwin time, the same for everyone (src/sim/clock.ts). Players are never told whose clock it is.
- The sun and moon are where they really are over Darwin right now (suncalc), the moon with its real phase (drawn as a lit sphere, so its shape and the way it faces are right).
- The day sky is the Preetham model with clouds (from three.js's SkyMesh). Added: twilight glow and a blue hour, a dark blue night sky, and stars that turn with the real sidereal time (random stars for now; a real star map could come later).
- The light follows the sky: the sun (warm and low at sunrise and sunset) or the moon is the light that casts shadows, ambient light and the haze take their colours from the sky, and the exposure rises as it gets dark, like eyes adjusting.
- Testing: `?time=HH:MM` on the test link shows today at that world clock time (docs/working.md). 05:00 on 5 Dec 2026 shows the crescent moon.

## Grass, trees, rocks
- Grass blades fill a square round the camera (46 m on High) and thin out with distance. Each blade belongs to a fixed spot in the world, so moving never makes it jump. Wind rolls across it in gusts.
- Trees and bushes are grown by EZ-Tree from its presets (oak, ash, bushes), drawn as instances with our own bark and leaf materials. Leaves sway and glow a little when looking towards the sun. Far trees have fewer, bigger leaves.
- Rocks are three scanned-style rocks, partly sunk into the ground.

## Quality and devices
- Graphics: Low, Medium, High (src/world/quality.ts): sharpness, shadows, how much grass, how many far trees, how fine the ground is. If frames drop below about 40 a second the game draws a little less sharp (never below 0.75), and goes back up when it can.
- Drawing is three.js's WebGPURenderer running on WebGL 2 for now, as that's the path checked in the screenshots (headless Chrome here can't show a WebGPU canvas). `?gl=webgpu` tries WebGPU. Once Luke has seen it work on his phone and computer, WebGPU can become the default where a browser has it.

## Still to look at
- Real star positions, the Milky Way, weather and seasons. The world is temperate with four seasons (Luke, 5 Dec 2026), but the sky still uses Darwin's latitude, so the sun's yearly path will need a temperate one when seasons come.
- The look should lean to the vision's palette: natural, muted greens and earthy browns (the preview's grass is greener than that). Smooth running comes first.
- Lazy-loading the 3D code behind the loading screen (the page's code is about 300 KB zipped).
