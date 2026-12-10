# Issue draft (DDGD.io): art modules under `stack/art`

**Title:** `TEMPLATE: art stack (modules, loader, particles)`

## Goal
Give every DDGD game one shared, swappable art structure so a game can change how it renders (static sprite, sprite sheet, pixel, 3D) without touching game logic.

## Decisions (from the design chat)
- Modules are **copied** into each game, as SDDM stacks are. No git submodules, no build step.
- Source lives in `DDGD.io` under `stack/art/`.
- Copy tool is Node (`scripts/art.mjs`), matching the existing `scripts/*.mjs`.
- First module: `sprite-static`: one image per sprite, motion faked by squash/stretch/bob/tilt, plus particles (dust, sweat, hit, slash, landing).
- Load order `.core` → selected modules → `.game`; later wins.

## Do
- [ ] `stack/art/.core/`: `resolve.js`, `fx.js`, `load.js`, `fx.json`, `module.json`
- [ ] `stack/art/sprite-static/`: `render.js`, `motion.json`, `module.json`, README
- [ ] `stack/art/README.md`: contract, layout, load order
- [ ] `scripts/art.mjs` (`list`, `add`, `update`; never overwrites) and `scripts/validate-art.mjs`
- [ ] Template `CLAUDE.md` rule: art is a manifest row plus a file in `assets/`; no hard-coded image paths or palette in JS
- [ ] Deploy workflow excludes `stack/`

## Done when
- [ ] `node scripts/art.mjs add sprite-static` in a fresh copy of the template gives a game that runs with zero images (fallback shapes) and with sprites
- [ ] `validate-art.mjs` fails on a missing file, unknown sprite or uninstalled module
- [ ] Particle count is capped by a tunable; particles are not spawned for units the viewer cannot see
- [ ] Checked at 390×844 touch and desktop

## Data or code?
Needs code (renderer, engine), then data only for sprites and presets.

## Prototype
Built first in Kageken (`stack/art/` + `art/modules/`); port by copying `stack/art/` to `DDGD.io` and deleting it from Kageken.

## Later modules (not in this issue)
`sprite-sheet`, `pixel`, `model-3d`, other rendering pipelines.
