# How the world looks (the live world behind the home screen, and the world you play in)

## The look: bright and stylised (Luke, 8 Dec 2026)
Luke brought Next Life back on 8 Dec 2026 and changed the look: full realistic 3D felt like too much, and he shared Prison Architect 2 screenshots as the look he likes. He picked "a new bright 3D world" for behind the main menu.
- Bright, clean, stylised 3D: chunky shapes, soft shading, saturated but natural colours, lots of small things (bushes with flowers, ferns, rocks) for detail. Prison Architect 2 is the guide for the feel, not something to copy: Next Life keeps its own shapes and, later, its own characters.
- Everything in the world is made in code (src/world/shapes.ts and each part's own file), coloured in its shape or its shader. No photo textures, so it loads fast and every new thing is cheap to add.
- All the colours are data: content/world.json, look (ground, road, rocks, moss, bark, wood, ferns, sticks, pebbles), and each tree kind's own colours in trees.kinds. Change them there.
- Drawn with Neutral tone mapping, which keeps the colours true (ACES, used before, dulled them), a little brighter by day and darker at night so night looks like night (src/world/view.ts, EXPOSURE and NIGHT_EXPOSURE).
- (Before 8 Dec the world was realistic, aiming at Sons of the Forest: photo textures, EZ-Tree trees, scanned rocks. That's in git history if ever wanted.)

## The land and what's on it
- A meadow clearing with a road through the middle and the big lone oak north of it, an uneven forest edge about 34 m out, and forest beyond. The world players walk in is 100 m x 100 m (src/sim/land.ts, WORLD_HALF); land is drawn out to 130 m each way, rising into low hills, so the world never ends at a cliff.
- Heights, bare patches and the road come from src/sim/land.ts; trees, bushes and rocks from seeded layouts (src/sim/layout.ts). The settings are in content/world.json. Same seeds, same world: nothing that exists may ever move. New kinds of thing get a seed of their own.
- The ground (src/world/terrain.ts): soft patches of lighter and darker green in the meadow with a fine grain, worn grass where it's bare, and a mossy green forest floor with patches of fallen needles.
- The road (Luke, 8 Dec 2026: the start of a small town he adds to as players join, "just road for now"; the pond went then): a straight road east to west through the middle of the clearing, through the forest and over the hills both ways (content/world.json, road). 6.5 m of dark grey asphalt with a dashed white line down the middle (3 m dashes, 3 m gaps) and a thin white line along each edge, and a gravel verge each side. It's painted onto the ground per pixel (src/world/terrain.ts, paintRoad), so it follows the land exactly and its lines stay crisp. The land is levelled across it, and nothing grows or lies on it or right beside it (src/sim/layout.ts, nearRoad). It can be inspected ("Road").
- Nothing tall stands in the ring the home screen's camera circles over (CAMERA_RING, 17 to 29 m out).

## Trees, bushes, rocks and the rest
- Trees (src/world/trees.ts, kinds in content/world.json trees.kinds): pines and firs are stacked cones, lighter towards the top; oaks, ash and birch a trunk with a few branches under a crown of soft, lumpy balls that shade together like one big ball (darker inside and underneath); birch has a white trunk with dark marks. Shorter and chunkier than real trees (fir about 17 m, pine 14 m, oak 11 m, the big oak 13 m), so the camera sees over the forest. Crowns sway a little in gusts. They cast shadows but don't take them (shadow patches broke the soft crowns into jagged pieces).
- Bushes: a few soft balls on the ground, some with small white or pink flowers.
- Rocks (src/world/rocks.ts): three chunky shapes with flat, cut faces in light greys, moss on top in the forest.
- Fallen logs (src/world/logs.ts): brown bark with soft stripes, moss along the top, pale wood with rings at the broken ends.
- Sticks and pebbles (src/world/litter.ts) on the forest floor and here and there in the meadow.
- Ferns (src/world/ferns.ts): clumps of arching fronds with a leafy outline drawn in the shader, bright green, a darker rib down the middle.
- Grass near you (src/world/grass.ts): short, chunky blades in the meadow's own greens, lighter at the tips, with flowers (white, yellow, purple and pink) in patches. None on the road. Past the blades, the ground's colour carries on.

## Sky and time
- One world clock, the same for everyone (src/sim/clock.ts). Players are never told whose clock it is.
- The sun and moon are where they really are right now (suncalc), the moon with its real phase. The day sky is the Preetham model with clouds; twilight glow, a dark blue night sky and stars that turn with the real sidereal time.
- The light follows the sky: the sun (warm and low at sunrise and sunset) or the moon casts the shadows, ambient light and a light haze take their colours from the sky.
- Testing: `?time=HH:MM` on the test link shows today at that time on the world clock (docs/working.md).

## Keeping it smooth
The rule: what's drawn each frame depends only on what's near you, never on how big or thick the world is.
- Each tree kind has two shapes: its full shape near you and a simpler one further off. Nearest first, only as many trees as fit in the setting's triangle budget get the full shape (src/world/quality.ts, treeDetail and nearTriangles); the simpler ones cast shadows on Medium and High.
- Ferns are drawn within 14 to 26 m, sticks and pebbles within 10 to 26 m, rocks within 35 to 80 m (by setting), with their full shape and shadow only near you.
- Budgets a frame, shadows included: Low 450k triangles and 60 draws, Medium (most phones) 1 million and 110, High 3 million and 180. `npm run budget` measures the costliest views and fails if one is over. On 8 Dec 2026 the new look measured 0.17 to 0.29 million on Low, 0.39 to 0.53 million on Medium and 0.9 to 1.15 million on High, all under 60 draws.

## Quality and devices
- Graphics: Low, Medium, High (src/world/quality.ts): sharpness, shadows, how much grass, how many far trees, how far full trees, ferns and rocks are drawn, how fine the ground is. If frames drop below about 40 a second the game draws a little less sharp (never below 0.75), and goes back up when it can. `?fps=1` shows frames a second, draws and triangles in the corner.
- Drawing is three.js's WebGPURenderer running on WebGL 2 for now, as that's the path checked in the screenshots. `?gl=webgpu` tries WebGPU.

## Still to look at
- People are still the realistic ones from before (docs/design/people.md): they'll need the new look too.
- Real star positions, weather and seasons. The world is temperate with four seasons (Luke, 5 Dec 2026), but the sky still uses Darwin's latitude, so the sun's yearly path will need a temperate one when seasons come.
