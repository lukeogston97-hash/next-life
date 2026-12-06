# Where the textures, models and code we didn't write came from

Everything here is free to use in a commercial game. Placeholders until Luke's own scans and models replace them.

| What | Where it came from | Licence |
| --- | --- | --- |
| Tree and bush shapes (src/world/vendor/ez-tree, changed to make geometry only) | EZ-Tree by Daniel Greenheck, github.com/dgreenheck/ez-tree, npm @dgreenheck/ez-tree 1.1.0 | MIT (LICENSE in that folder) |
| Oak bark (public/assets/bark) | Poly Haven "bark_brown_02", via EZ-Tree | CC0 |
| Leaves: oak, ash, aspen (public/assets/leaves) | EZ-Tree's library assets | MIT (EZ-Tree) |
| Ground: grass, dirt and dirt normal (public/assets/ground) | EZ-Tree's demo app assets | MIT (EZ-Tree) |
| Rocks (public/assets/rocks/rocks.glb, three rocks merged, Draco removed) | EZ-Tree's demo app assets ("Stones_1001" textures) | MIT (EZ-Tree) |
| Pine and birch bark, pine needles (public/assets/bark, leaves) | EZ-Tree's library assets (npm @dgreenheck/ez-tree 1.1.0); the barks are from TextureCan | MIT (EZ-Tree), CC0 (TextureCan) |
| Pine and small aspen tree presets (src/world/vendor/ez-tree/presets) | EZ-Tree 1.1.0 | MIT |
| People: base body, body shapes, game engine skeleton and weights | MakeHuman via MPFB2 (github.com/makehumancommunity/mpfb2, src/mpfb/data) | CC0 |
| People: hair, eyebrows, eyelashes, eyes and skin textures | MakeHuman's system assets, released CC0 by Data Collection AB, Joel Palmius and Jonas Hauquier (Sept 2020), as packed in the ara3d-data npm package 1.2.0 | CC0 |
| Hide texture (public/assets/people/hide.jpg) | Made by tools/people/build.py | Ours |
| Fern frond (public/assets/plants/fern.webp) | Drawn by tools/plants/fern.py | Ours |
| Simpler rock shapes for rocks away from you (made when the world loads) | meshoptimizer by Arseny Kapoulkine, as it comes with three.js (three/addons/libs) | MIT |
| The day sky and clouds (src/world/sky.ts) | three.js SkyMesh, the Preetham model | MIT (three.js) |
| Sun and moon positions | suncalc by Volodymyr Agafonkin | BSD-2-Clause |
| Fonts: Jost (the wordmark), Inter (the interface) | Google Fonts via Fontsource | SIL Open Font License |

How the files were made (5 Dec 2026): ground and bark textures re-saved as JPG (grass at 512 px), bark ambient occlusion and roughness packed into one texture (oak_orm.jpg: red is occlusion, green is roughness), leaves saved as WebP with transparency, rocks merged into one GLB with shared textures using gltf-transform.

People (5 Dec 2026): `python3 tools/people/build.py --mpfb <MPFB2 checkout> --ara3d <ara3d-data package folder>` rebuilds public/assets/people. Get the sources with `git clone --depth 1 https://github.com/makehumancommunity/mpfb2` and `npm pack ara3d-data@1.2.0` (then untar it). The script reads the MakeHuman files directly (tools/people/pack.py reads ara3d's packed format); no code from either project runs in the game. Skins are 1024 px JPG, hair 1024 px grey PNG, eyes 256 px.
