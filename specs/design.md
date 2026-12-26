# GAME NAME — Design

> **One line:** what the player does, and why it's fun.

| Status | Size | Players | Stack | Based on |
|---|---|---|---|---|
| wip | evening / weekend | solo / hotseat / online | Vanilla JS + canvas | Game A, Game B |

**Kill if:** the test that tells you to stop, in one sentence.

---

## 1. Core loop

```mermaid
flowchart LR
  A[Start] --> B[Player acts] --> C[Game reacts] --> D{Win or lose?}
  D -- no --> B
  D -- yes --> E[Score / restart]
```

- **Hook:** the one rule that makes this different
- **Fail state:** how you lose
- **Win state:** how you win

## 2. Rules

### Turn / frame
- Bullet per rule. Short.

### Edge cases
- What happens when two rules collide

## 3. Content as data

Everything the player meets is a row in `data/*.json`. Logic reads rows; it never hard-codes them. Any number field may be a **tunables key** (string); `data.js` swaps it for the value on load.

| File | One row is | Key fields |
|---|---|---|
| `data/units.json` | ninja / samurai / target / civilian | `hp`, `sword_dmg`, `walk_speed`, `run_noise`, `view_deg`, `abilities` |
| `data/noise.json` | a noise source | `radius`, `pings_all`, `marks_to` |
| `data/abilities.json` | a samurai ability | `cooldown_s`, `effect`, `duration` |
| `data/consumables.json` | a ninja consumable | `effect`, `duration`, `damage` |
| `data/chunks.json` | a placeable village chunk | `size`, `connects`, `roof`, `doors`, `ladders`, `waypoints` |
| `data/biomes.json` | a kind of map (#30) | `weight`, `set` (tunables it overrides while the map is built and filled), `props`, `house_chance`, `inner_houses`, `river_width`, `keep_paths`, `target_hp_mult`, colours. Chunks name theirs in `biomes` (none = village) |
| `data/tunables.json` | feel constants | flat key → value |

Village: `village.js` `generateVillage(seed, data)` is pure and deterministic. A monotone west→east road staircase of 16-tile chunks (`village_cols` × `village_rows`); buildings sit N/S of road cells with doors facing it; `?seed=` in the URL picks the seed. Check: `node scripts/test-village.mjs` (determinism + route time over 200 seeds).

Check: `node scripts/validate-data.mjs` (unknown ids and unknown tunable references fail).

### Tunables (`data/tunables.json`)

Every number from the README lives here (speeds, view cones, HP formula inputs, noise ranges, durations). Speeds are body-widths per second and are first guesses to tune by playtest.

## 4. Screens

```mermaid
flowchart LR
  T[Title] --> P[Play] --> R[Result] --> T
```

## 5. MVP (first build)

- [ ] Smallest playable thing
- [ ] ...

## 6. Roadmap

One issue = one thing. Order is a suggestion.

| # | Issue | Status |
|---|---|---|
| #1 | Stage 1: offline core loop (#2–#15) | Built, needs playtest |
| #16 | Stage 2: online and voice | Planned |
| #25 | Stage 3: content and polish | Planned |

## 7. Inspiration

From the source notes (brain `projects/gamedev/`). Short quotes only.

- **Note:** `note.md` — what it adds
- **Prior art:** games that do something similar, and what to take or avoid

## 8. Open questions

- [ ] Question → who/what decides it (playtest, Dan, data)

---

Decisions go in [`decisions.md`](decisions.md) (append-only).
