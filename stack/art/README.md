# stack/art: art modules for DDGD games

Art is split into swappable **modules** so a game can use static sprites, sprite sheets, pixel art or 3D without game logic changing. Modules are **copied** into each game (no build step, no submodule); a game may edit its copy.

| Folder | Kind | What |
|---|---|---|
| `.core/` | autoload | Preset merge, manifest validation, particle engine (`fx.js`), browser loader. Every game gets it |
| `sprite-static/` | selectable | One image per sprite; squash, stretch, bob, tilt; particles |
| *(later)* `sprite-sheet/`, `pixel/`, `model-3d/` | selectable | Other pipelines behind the same contract |

## Use it in a game

```bash
node scripts/art.mjs add sprite-static     # copies .core + module into art/modules/, lists it in art/art.json
node scripts/art.mjs update                # copies new files only; changed files are reported and kept
node scripts/validate-art.mjs              # modules installed, files exist, match rules resolve
```

The game calls `loadArt(T)` once and `art.drawEntity(...)` per unit; if it returns false, the game draws its own fallback shape.

## Layout in a game

| Path | What |
|---|---|
| `art/art.json` | `modules` list, and `groups` (`units`, later `props`...): module, `match` rules, `sprites` |
| `art/modules/<name>/` | Copied module |
| `art/modules/.game/` | This game's overrides (`module.json` lists them: `"presets": ["motion", "fx"]`) |
| `assets/` | Images and models |

## Load order

`.core` (base) → modules in `art.json` order → `.game`. Later wins, merged by preset name. (SDDM stacks do the opposite for autoload; art needs game overrides on top.)

## Module contract

| File | Required | Purpose |
|---|---|---|
| `module.json` | yes | `name`, `version`, `kind`, `requires`, `presets` (preset JSON files to merge) |
| `render.js` | selectable modules | `export function create({ cfg, motion, images, fx, T })` returning `{ drawEntity(ctx, world, e, outline, dt, spriteId) }`, `false` when it cannot draw |
| `motion.json`, `fx.json` | optional | Presets, listed in `module.json` |
| `README.md` | yes | How to author assets for this module |

Rules: modules read game state and never change it; particles spawn only for units that are drawn (fog of war must not leak).
