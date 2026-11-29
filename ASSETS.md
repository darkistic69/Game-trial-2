# Asset sources and licences

## Bundled assets

| Asset | Source | Licence | Notes |
| --- | --- | --- | --- |
| `vendor/three.module.js`, `vendor/three.core.js`, `vendor/addons/**` | [three.js](https://threejs.org/) (vendored local build, r188dev) | MIT — see `vendor/THREE_LICENSE.txt` | Bundled so the game has **no CDN or network dependency** and works from any GitHub Pages subpath. Includes `GLTFLoader`, `BufferGeometryUtils` and `SkeletonUtils`. |
| All characters, terrain, water, particles, UI art | Original procedural geometry and CSS created for this project | Original work, free to use with the project | Characters use a shared low-poly humanoid rig (`src/entities/character.js`). |
| Music, ambience and all sound effects | Procedurally generated in `src/core/audio.js` with the Web Audio API | Original work, free to use with the project | No audio files, samples or external services. |

### CC BY 4.0 model pack (bundled under `assets/models/`)

These optional GLB models are loaded by `src/core/assets.js` and placed by `src/world/props.js`. Every model also has a procedural fallback, so the game still runs if a file is missing.

| File | Model | Author | Source | Licence |
| --- | --- | --- | --- | --- |
| `low-poly-tree-stump.glb` | Low Poly Tree Stump | vinish.dev | https://vinish.dev/free-3d-models/ | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `low-poly-fallen-log.glb` | Low Poly Fallen Log | vinish.dev | https://vinish.dev/free-3d-models/ | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `low-poly-cliff.glb` | Low Poly Cliff | vinish.dev | https://vinish.dev/free-3d-models/ | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `low-poly-dead-tree.glb` | Low Poly Dead Tree | vinish.dev | https://vinish.dev/free-3d-models/ | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `low-poly-autumn-tree.glb` | Low Poly Autumn Tree | vinish.dev | https://vinish.dev/free-3d-models/ | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `low-poly-birch-tree.glb` | Low Poly Birch Tree | vinish.dev | https://vinish.dev/free-3d-models/ | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `low-poly-oak-tree.glb` | Low Poly Oak Tree | vinish.dev | https://vinish.dev/free-3d-models/ | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `medieval_village.glb` | Medieval Village | iedalton | https://sketchfab.com/3d-models/medieval-village-0e7dd1fd2cd64f828b625021e30704d4 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `free_modular_castle_kit.glb` | [Free] Modular Castle Kit | SimplePolygon | https://sketchfab.com/3d-models/free-modular-castle-kit-df51baa84f5349358ed61e2c0b21e673 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `free_fantasy_orc_weapons.glb` | [FREE] Fantasy Orc Weapons | SimplePolygon | https://sketchfab.com/3d-models/free-fantasy-orc-weapons-ccd36675039443d1a201c986d6f99c31 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

**Attribution notice:** Model credit text above is reproduced from the glTF `asset.copyright` / `asset.extras` metadata in each downloaded file. CC BY 4.0 requires credit, a licence link and an indication of changes. Changes made here: models are rescaled to world units, their PBR materials are converted to shared flat-shaded Lambert materials for low-end performance, and some are rotated or placed as distant landmarks.

These models are **not CC0**, unlike the packs listed below. Keep this table and the model files together if you redistribute the project.

## Other permissive packs identified for later phases

These are **not bundled**. They were identified as suitable sources; direct automated download was blocked during early development, so procedural low-poly substitutes were used instead.

| Pack | Download page | Licence | Intended use |
| --- | --- | --- | --- |
| Kenney Nature Kit | https://kenney.nl/assets/nature-kit | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Additional trees, rocks and terrain props. |
| Quaternius Medieval Village Mega Kit | https://quaternius.com/packs/medievalvillagemegakit.html | CC0 1.0 | Village buildings and props for later regions. |
| Quaternius Medieval Weapons | https://quaternius.com/packs/medievalweapons.html | CC0 1.0 | Swords, axes, shields and staffs for weapon variety. |

## Fonts and icons

The UI uses CSS font stacks (`Georgia`, system UI fonts) and Unicode glyphs only — no downloaded fonts, icon fonts or images.

## Story note

The full main story — the missing parents, five artifacts, the masked warriors, Darian's betrayal, Malakar's awakening, the parents' sacrifice and both endings — is preserved in the game data (`src/core/config.js`) and will be implemented in later phases. Phase 1 intentionally contains only the Eldoria demo.
