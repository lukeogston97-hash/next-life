# Where the textures, models and code we didn't write came from

Everything here is free to use in a commercial game.

The world itself (ground, water, trees, bushes, rocks, logs, sticks, pebbles, ferns) is made in code in the bright, stylised look, with no textures or models from outside (8 Dec 2026). The old realistic textures, rocks and EZ-Tree went then; they're in git history (before 8 Dec 2026) if ever wanted.

| What | Where it came from | Licence |
| --- | --- | --- |
| People: base body, body shapes, game engine skeleton and weights | MakeHuman via MPFB2 (github.com/makehumancommunity/mpfb2, src/mpfb/data) | CC0 |
| People: hair, eyebrows, eyelashes, eyes and skin textures | MakeHuman's system assets, released CC0 by Data Collection AB, Joel Palmius and Jonas Hauquier (Sept 2020), as packed in the ara3d-data npm package 1.2.0 | CC0 |
| Hide texture (public/assets/people/hide.jpg) | Made by tools/people/build.py | Ours |
| The day sky and clouds (src/world/sky.ts) | three.js SkyMesh, the Preetham model | MIT (three.js) |
| Sun and moon positions | suncalc by Volodymyr Agafonkin | BSD-2-Clause |
| Fonts: Jost (the wordmark), Inter (the interface) | Google Fonts via Fontsource | SIL Open Font License |

People (5 Dec 2026): `python3 tools/people/build.py --mpfb <MPFB2 checkout> --ara3d <ara3d-data package folder>` rebuilds public/assets/people. Get the sources with `git clone --depth 1 https://github.com/makehumancommunity/mpfb2` and `npm pack ara3d-data@1.2.0` (then untar it). The script reads the MakeHuman files directly (tools/people/pack.py reads ara3d's packed format); no code from either project runs in the game. Skins are 1024 px JPG, hair 1024 px grey PNG, eyes 256 px.
