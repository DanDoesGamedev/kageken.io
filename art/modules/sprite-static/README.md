# sprite-static

One image per sprite; motion is procedural.

- **Author:** one PNG or SVG per sprite, drawn facing right (it mirrors when moving left unless `"mirror": false`), feet near the bottom, transparent background.
- **Register** in `art/art.json` under a group: `file`, `height` (world tiles, body is ~1 tile wide), `anchor` (`[x, y]` as a fraction of the image; `[0.5, 0.9]` = feet).
- **Tune** feel in `motion.json` (per-state squash, stretch, bob, tilt, lean; which particle each state emits). Override in `art/modules/.game/motion.json`.
- **Particles** are presets in `.core/fx.json`; add or override in `.game/fx.json`.
- A sprite with no image draws the game's fallback shape.
