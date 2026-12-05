# Where the textures, models and code we didn't write came from

Everything here is free to use in a commercial game. Placeholders until Luke's own scans and models replace them.

| What | Where it came from | Licence |
| --- | --- | --- |
| Tree and bush shapes (src/world/vendor/ez-tree, changed to make geometry only) | EZ-Tree by Daniel Greenheck, github.com/dgreenheck/ez-tree, npm @dgreenheck/ez-tree 1.1.0 | MIT (LICENSE in that folder) |
| Oak bark (public/assets/bark) | Poly Haven "bark_brown_02", via EZ-Tree | CC0 |
| Leaves: oak, ash, aspen (public/assets/leaves) | EZ-Tree's library assets | MIT (EZ-Tree) |
| Ground: grass, dirt and dirt normal (public/assets/ground) | EZ-Tree's demo app assets | MIT (EZ-Tree) |
| Rocks (public/assets/rocks/rocks.glb, three rocks merged, Draco removed) | EZ-Tree's demo app assets ("Stones_1001" textures) | MIT (EZ-Tree) |
| The day sky and clouds (src/world/sky.ts) | three.js SkyMesh, the Preetham model | MIT (three.js) |
| Sun and moon positions | suncalc by Volodymyr Agafonkin | BSD-2-Clause |
| Fonts: Jost (the wordmark), Inter (the interface) | Google Fonts via Fontsource | SIL Open Font License |

How the files were made (5 Dec 2026): ground and bark textures re-saved as JPG (grass at 512 px), bark ambient occlusion and roughness packed into one texture (oak_orm.jpg: red is occlusion, green is roughness), leaves saved as WebP with transparency, rocks merged into one GLB with shared textures using gltf-transform.
