# THE LAST SEAL

A third- or first-person 3D fantasy RPG that runs directly in a web browser. Built with HTML5, CSS3, JavaScript, Three.js and Web Audio. No engine, no build step, no backend, no paid services.

**Current milestone: Phase 1 — a complete, playable demo in Eldoria.**

---

## Play it

### Locally (no install required besides Python, already on most PCs)

ES modules need `http://`, so don't double-click `index.html`. From this folder run:

```powershell
python -m http.server 8000
```

Then open <http://localhost:8000/> in Chrome, Edge, Firefox or Safari.

Alternative: `npx serve .` if you have Node installed.

### GitHub Pages

1. Create a new public GitHub repository.
2. Upload **every file and folder in this directory**, keeping the structure exactly as-is (including the hidden `.nojekyll` file and the `vendor/` folder).
3. In the repository, go to **Settings → Pages → Build and deployment**.
4. Set **Source = Deploy from a branch**, choose `main` / `/ (root)`, and save.
5. After a minute or two the game is live at `https://<your-name>.github.io/<repository-name>/`.

All paths in the project are relative, so it works at a repository subpath as well as at a custom domain root. No build command, no environment variables, no API keys.

> If `.nojekyll` is missing, GitHub's Jekyll step may ignore folders that start with an underscore — this project doesn't use any, but the file is included for safety.

---

## Controls

| Action | Key |
| --- | --- |
| Move | `W A S D` or arrow keys |
| Look around | Mouse (click the game to capture the pointer) |
| Sprint | `Shift` (drains stamina) |
| Jump | `Space` — jump over Thornfang's shockwave |
| Dodge roll | `Q` — brief invulnerability |
| Light attack / 3-hit combo | Left mouse button |
| Heavy attack | `E` |
| Block | Hold right mouse button |
| Interact / talk / advance dialogue | `F` (or click dialogue choices) |
| Use healing potion | `1` (or Inventory → USE) |
| Inventory | `I` |
| World map | `M` |
| Pause / save / settings | `Esc` |
| Skip cinematic | `Esc` |
| Camera distance | Mouse wheel, or Settings (third person only) |
| Switch first / third person | `V`, or Settings → Camera view |

---

## Phase 1 content

- Full main menu, settings, pause, save/continue, death/respawn screens — every button works.
- Third-person camera with mouse orbit, smooth follow, wall collision, shake and adjustable distance/sensitivity, plus a first-person mode (`V`) with an animated weapon viewmodel.
- Player with procedural humanoid rig, walk/run/idle/attack/block/roll/hurt/death animation, gravity and sliding collision.
- Real combat: 3-hit light combo, heavy attack, blocking, guard break, stamina economy, damage, hit reactions, knockback, XP and levelling with visual armour upgrades.
- Enemy AI: bandits and wolves patrol, detect, chase, telegraph attacks, strike, guard, stagger and die.
- **Thornfang** mini-boss: two phases, three telegraphed attacks (cleave, lunge, shockwave), arena, health bar, intro cinematic and death sequence.
- Forest, river, waterfall, mountains, stone bridge, seven houses, village well, campfire, ruins, bandit camp, watchtower, hidden chests and an ancient gate — built with instanced meshes and low-poly geometry.
- Three NPCs with dialogue, four-stage quest chain, quest tracker, objective beacon, distance marker.
- Inventory with usable potions and quest loot, world map of all five continents and the secret sixth location (locked for later phases).
- Day/night lighting cycle, procedural music/ambience/SFX via Web Audio, toasts, damage vignette, cinematic letterboxing.
- Low / Medium / High graphics presets that immediately change render resolution, shadows, instanced object counts and fog.

### Quest walkthrough

1. Walk into the village square and press `F` near **Eldrin** (the old scholar by the well).
2. Cross the stone bridge south-east and defeat **four bandits** at the old mill camp.
3. Return north to the **ancient gate** in the ruins and press `F` to examine it.
4. Step into the arena and defeat **Thornfang**. Jump or roll when you see the purple shockwave ring.
5. Return to **Eldrin** for your reward: XP, potions and the **Emerald Shard**.

Optional: talk to the merchant for a free potion, and search the three hidden chests.

---

## Project structure

```
the-last-seal/
├── index.html          # entry point + import map (works on GitHub Pages)
├── style.css           # fantasy UI theme
├── .nojekyll
├── vendor/             # vendored Three.js (MIT) — no CDN dependency
│   ├── three.module.js
│   ├── three.core.js
│   └── THREE_LICENSE.txt
├── src/
│   ├── main.js         # game loop, state machine, wiring
│   ├── core/           # config, input, audio, save, settings, math
│   ├── world/          # terrain, water, forest, village, ruins, camp
│   ├── entities/       # player, humanoid rig, enemies, boss
│   ├── systems/        # camera, quests
│   └── ui/             # HUD, menus, dialogue, inventory, map
├── assets/             # ready for licensed GLB models and audio
├── tools/
│   └── smoke-test.mjs  # automated headless browser test
└── ASSETS.md           # asset sources, licences, attribution
```

The game is intentionally modular: Phase 2 onwards adds new `World` regions and new `Enemy`/`Boss` definitions without rewriting the engine.

---

## Performance notes

- Instanced meshes for trees, rocks and grass; counts scale with the quality preset.
- Fog-culled draw distance; frustum culling; deterministic terrain generated once.
- Low preset renders at 0.75× device pixel ratio with no shadows — aimed at integrated graphics.
- Lights are limited to a hemisphere light, one directional sun and (on High only) one small point light.
- Particles come from a single reusable `Points` buffer; no texture downloads.

## Automated test

With the game served on `http://127.0.0.1:8137/`:

```powershell
$env:TEST_URL='http://127.0.0.1:8137/index.html'; node tools/smoke-test.mjs
```

It loads the game in headless Chrome, checks for runtime errors, exercises movement/jump/attack input, plays through the quest via `window.__TLS`, verifies saving, and writes `tools/screenshot.png`.

---

## Roadmap

| Phase | Status | Content |
| --- | --- | --- |
| 1 — Playable demo | ✅ Complete | Village, forest, combat, one mini-boss, one quest, save system |
| 2 — Eldoria | Planned | Full continent, five bosses, Emerald Heart, side quests, merchant economy |
| 3 — Other continents | Planned | Norvane, Solmara, Vaelora, Aurelith; artifacts and regional bosses |
| 4 — Main story | Planned | Companions, masked warriors, parents' reveal, traitor |
| 5 — Final battle | Planned | Abyssal Throne, Malakar, sacrifice, two endings |
| 6 — Polish | Planned | More audio, cinematics, optimisation, extra graphics options |

The full story, all five continents, both endings and all named bosses are already documented in `src/core/config.js` and `ASSETS.md` so later phases can be added without changing the architecture. No part of the requested story has been replaced.

---

## Credits

- Three.js — MIT licence, © three.js authors (see `vendor/THREE_LICENSE.txt`).
- Core terrain, characters, animation, UI, audio and effects are original procedural work created for this project.
- Ten optional CC BY 4.0 low-poly GLB models (trees, stumps, a log, cliffs, a village, a castle kit and weapons) are bundled under `assets/models/` and placed by `src/core/assets.js` + `src/world/props.js`. Each has a procedural fallback; large landmarks are hidden on Low quality.
- See `ASSETS.md` for full attribution, licence links and other permissive packs identified for later phases.
