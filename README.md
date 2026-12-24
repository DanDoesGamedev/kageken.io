# Kageken

Asymmetric online party game for the browser. **Ninja** hide among the villagers and try to kill the target. **Samurai** escort the target from A to B and must tell ninja apart from civilians.

Inspired by *Hidden in Plain Sight* and *Splinter Cell: Pandora Tomorrow* (Spies vs Mercs).

| Status | Players | Round | Stack | Platforms |
|---|---|---|---|---|
| wip · design | 4–8, bots fill gaps | 5–10 min | Vanilla JS + canvas, WebRTC | Desktop + mobile browser (landscape) |

---

## The pitch

- **Ninja** look like civilians. They see all round but not far (360°, 14 tiles) and move silently when walking. Round 1 gives every ninja the same three items: kunai ×3, smoke and disguise. From round 2 each ninja picks three.
- **Samurai** are strong and see further, but only in a narrow cone (110°, 20 tiles), and sprint only in straight lines. A samurai who kills 3 innocents commits **seppuku**.
- **Target** walks a set route at 0.5× ninja walking speed. Both teams always know where it is.
- **Vision and fog of war** are the core of the asymmetry.

## Win conditions

| Team | Wins when |
|---|---|
| Ninja | The target dies, or every samurai is dead |
| Samurai | The target reaches B, or every ninja is dead |

- No hard timer. An uninterrupted target reaches B in **3–6 min**, depending on level size.
- The target **stops and cowers** while combat is happening nearby.
- When a player dies they **spectate**, and everyone sees "X killed Y".

## Teams (cap 8)

Default ratio is **two ninja per samurai** (`ninja_per_samurai` 2 in `data/tunables.json`, #221), each team at least 2. The target's HP always scales with the ninja count.

| Players | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|
| Ninja | 2 | 3 | 4 | 5 | 5 |
| Samurai | 2 | 2 | 2 | 2 | 3 |

**Bots** fill empty slots at 3 difficulty levels:

| Level | Bot knows |
|---|---|
| Easy | Only its own vision cone |
| Normal | Also hears noise |
| Hard | Also remembers recent ninja positions and uses abilities well |

## Combat

| | HP | Regen | Sword dmg | Notes |
|---|---|---|---|---|
| Ninja | 4 | none | 2 (short sweep) | Kunai 1 dmg |
| Samurai | 8 | slow | 3 (wide sweep) | **+1 vs marked ninja** (one-hit kill). Auto-blocks when standing still and facing the attack |
| Target | 3 + 1×ninja (`target_hp_base`, `target_hp_per_ninja`) | 1 HP / 30 s | — | — |
| Civilian | 1 | — | — | — |

- **Backstab:** +1 damage, for everyone.
- **Friendly fire:** on, for everyone.
- **Balance intent:** a samurai beats a ninja 1v1, and two ninja working together beat a samurai.

## Movement and noise

| | Walk | Run |
|---|---|---|
| Ninja | Silent | Soft footsteps. No speed lost when turning |
| Samurai | Soft footsteps | Loud footsteps. Sprints after a moment of straight-line movement; turning stops the sprint |

- Anyone who makes noise shows as an off-screen indicator or highlight to players within hearing range. The mark fades 1 s after the noise stops.
- **Civilians** make the same noise as ninja and can be noise-marked too.
- **Fog:** outside your cone you see the map, but not units.

| Noise source | Radius (body widths) |
|---|---|
| Ninja / civilian run, roof or branch landing | 8 |
| Samurai walk | 8 |
| Underbrush | 12 |
| Samurai run, river | 20 |
| Combat (also pings everyone) | 24 |

## Abilities

### Samurai

| # | Ability | Cooldown | Effect |
|---|---|---|---|
| 1 | **Yell** | 90 s, used on a hit or a miss | One tap: goes to the nearest person in view, shown in brackets. Marked ninja is visible to all samurai for 30 s. Marking a civilian does nothing |
| 2 | **Direct target** | none | Order the target to stop or move. Off-route, it must return to the route before continuing. Ignored while it cowers |
| 3 | **Clear area** | 75 s | Nearby civilians flee (each reacts after a random delay of up to 2 s). Ninja who stay are exposed |

**Seppuku:** killing a civilian or another samurai counts as 1 strike; the 3rd strike triggers seppuku (`samurai_strike_limit`). Seppuku is permanent: that samurai never respawns.

### Ninja

| Key | Ability | Cooldown | Effect |
|---|---|---|---|
| Q | **Dodge roll** | 5 s | First slot. A quick roll of 4 tiles along your facing: slow, fast, slow. No invulnerability and no attacking mid-roll. Samurai who see it know you're a ninja for 5 s |

### Ninja items

A ninja carries `kit_size` (3) of the items in the ninja's `loadout` row in `data/units.json`. Round 1 is fixed (`first_kit`). From round 2 you pick on the result card, and your last pick is remembered. Bots draw a random three from `bot_kit`. Every item is one tap; thrown ones go the way you face.

Every ability and consumable row in `data/abilities.json` and `data/consumables.json` has `"enabled": true` (#172). Set `false` to remove it from the bar, the loadout and bot use. Cooldown, duration, radius, damage and `charges` (a loadout slot without its own `charges` uses the row's, default 1) are all on the row.

| Item | Effect |
|---|---|
| **Smoke bomb** | Stationary cloud for 5 s. Inside it, everyone sees outlines only. Off-screen indicators and target sense don't work on anyone in the cloud |
| **Grapple** | Climb to the nearest roof or tree branch. Can't be used while under a roof |
| **Noisemaker** | Civilians (not the target) gather around it. Everyone can see it. Lasts 15 s |
| **Kunai** | Thrown the way you face, in a straight line at slow-to-medium speed, 1 dmg. It bends to a samurai or the target within 23° of that line (`kunai_assist_deg`), never to a villager. Samurai can swipe it out of the air or block it. Thrown from a roof, it is wasted. Hits civilians |
| **Fake chat** | Look like a villager having a chat. Small noise; villagers nearby may answer. ×5 |
| **Disguise** | Clothes change: switch to another random civilian look. Takes 5 s, during which the ninja can't move and a progress bar is visible to everyone. Clears an active mark, ping or hit reveal |

**Killing a civilian** pings that ninja to everyone for 10 s and makes nearby civilians flee.

**Hitting a samurai** reveals that ninja for 10 s, but only to samurai who see it (any distance) or are within combat noise range (24 tiles). Each one keeps it while it watches. **Standing within 1 tile** of a samurai reveals the ninja to that samurai only.

## Levels (procedural)

Seeded JSON chunks are placed along a generated road. The seed picks A and B, and everyone sees the route.

**Interiors:** from outside you see the roof, and can't see in unless a door is open. From inside you see the room, plus outside through doors and windows. Windows are one way: they never let anyone see in (#93).

| Biome | Features | Status |
|---|---|---|
| **Village** (~70 civilians on routine loops) | Rooftops (ninja grapple), ladders at fixed points (both teams), interiors with doors that hide the outside behind fog | **MVP** |
| City | Crowded, few roof routes, narrow alleys, so ambushes come fast for both sides | Later |
| Wilderness | Road route. Trees block sight; rivers are loud to cross; bridges, ditches and banks give hiding spots; underbrush is noisy; bushes hide ninja; scattered houses | Later |

## Controls

| | Desktop | Mobile (landscape) |
|---|---|---|
| Move | Keyboard (walk by default, hold to run) | Drag (a slow drag walks) |
| Attack | Hotkey or mouse | Double-tap |
| Abilities and items | Hotkeys, one press | One tap on the button. Only *Direct target* needs a second tap, for the place |
| Leave roof or branch | Drop anywhere (makes landing noise) | Same |
| Chat | Text chat | Proximity voice |

- **Voice** is proximity-based, not team-based, on both platforms. Range 12; samurai speak and hear at 24.
- Samurai speech noise-marks them to ninja. **Ninja speech never marks them to samurai.**
- **Voice (#21):** mic button or V, off by default. The host mixes the sound per player, so nobody receives a voice from out of range. `voice_*` in `data/tunables.json`.
- **Text chat (#22):** Enter to type (keyboard only; phones see the lines). Proximity-based, same ranges as voice. Sending a message counts as speech-noise for 2 s; typing itself is silent.
- **Lobby (#17):** *Play online* > *Create a room* gives a five-letter code and an invite link (`?room=ABCDE`). The host sets players, bots and match length. The game runs peer to peer with the host in the middle; the Cloudflare Worker in `worker/` only introduces browsers to each other (setup: [`worker/README.md`](worker/README.md)). The button is hidden until `signal_url` is set in `data/tunables.json`.

**How a round runs online (#18):** the host's browser runs the only real simulation. Joiners send their controls 30 times a second and get a picture of the world back 15 times a second. Your own movement, swings and dodge roll show at once; everyone else is drawn 0.12 s in the past so they move smoothly. The host judges a joiner's strike against what that joiner's screen showed, up to 0.4 s back. An online match plays all its rounds and each player counts the rounds their own side won; the round goes on behind menus and while the host's tab is in the background. All values: `net_*` in `data/tunables.json`.

**Seats (#20):** two or more people are always spread over both sides, and everyone takes turns as samurai. Bots fill the empty seats. Join while a round is running and you take over a bot; leave and a bot takes over from you.

**Lost connections (#24):** after 6 s of silence (`net_lost_s`) a player's body goes to a bot; they can join again with one tap. If the host is gone, the round ends for everyone. On a phone, locking the screen counts as leaving, so host from a computer if you can.

**Fair play (#19):** the host sends each joiner only what their character can see or hear. An unexposed ninja arrives as a villager, so reading the network data gives nothing away. The host's own browser does hold everything: play with a host you trust.

## Menus

- **How to play:** on the title screen: ninja, samurai, target and the basic controls. The text is each unit's `explainer` in `data/units.json`
- **Bible:** samurai stats and abilities, ninja stats and consumables
- **Settings:** SFX volume, music volume, controls

Art style: simple vector, ink-wash and muted: paper beige, charcoal lines, one red accent for marks and blood.

---

## Run locally

Static site, no build step. You need a local server because `game.js` fetches JSON:

```bash
npx serve .
```

## Layout

| Path | What |
|---|---|
| `index.html` | Page shell with the **Quit** button back to the hub |
| `game.js` | Entry point |
| `art/` | Art config (`art.json`) and copied art modules (`art/modules/`). `assets/` holds images |
| `scripts/art.mjs` | Copies art modules from the DDGD.io template: `node scripts/art.mjs add <module> --from <path to DDGD.io/stack/art>` |
| `tick.js` | One simulation step, shared by offline play, the online host and the tests |
| `net.js`, `lobby.js` | Online: WebRTC transport, room screens |
| `voice.js` | Mic, host-side mixing, loudness |
| `speech.js` | Who hears whom, for chat and voice |
| `online.js`, `sync.js` | Online: host and joiner sessions; commands, snapshots, prediction |
| `worker/` | Signalling Worker (Cloudflare); not part of the Pages site |
| `data/` | Content as JSON. Feel constants live in `tunables.json` |
| `specs/design.md` | Full design: loop, rules, data schemas, MVP, roadmap |
| `specs/decisions.md` | Append-only decisions log |
| `ddgd.json` | Hub card. Check it with `node scripts/validate-manifest.mjs` |
| `.github/` | Issue templates; deploy workflow |

Built from the [DDGD.io](https://github.com/DanDoesGamedev/DDGD.io) template. The template README explains how hub listing, versions and screenshots work.

## Views

- **Isometric 3D** is the default (`iso-view.js`, `isokit.js`; numbers and colours in `data/iso.json`).
- **Zoom:** pinch, mouse wheel, or PgUp / PgDn (50% to 200%, kept between visits; `zoom_*` in `data/tunables.json`).
- **Flat:** add `?flat=1`. Also used by itself when WebGL 2 is missing or the graphics context is lost.
- **Light:** each map is day or dusk, picked from its seed (`duskChance`). `?time=day` or `?time=dusk` forces it.

## Match, watch mode and debug

- **Match (#96):** best of 3 by default (`rounds_to_win` 2 in `data/tunables.json`; the menu offers best of 1, 3 or 5). Your side flips after every round (`match_flip_sides`), bots fill the other seats, and the kit refreshes each round. The HUD shows `Round n/N · you–them`; the result card shows the score and a match-end card offers a new match. `?role=ninja&wins=2` in the URL starts a match.
- **Bot level (#23):** the menu's *Bots* list, or `?bots=normal`. Rows live in `data/bots.json`; each row's `set` overrides bot tunables for that level only.

  | Level | Knows | Does |
  |---|---|---|
  | Easy | What it sees | Blends in, stalks, escorts |
  | Normal | Also hears noise (a place, never who made it) | Samurai turn to noise; ninja join a fight they hear |
  | Hard | Also remembers an exposed ninja for 25 s, until it changes clothes | Ninja ambush the route and strike from smoke; samurai mark on sight |

- **Watch mode (#119):** pick *Watch (bots only)* in the menu or use `?role=watch`. Every slot is a bot; Tab (or double-tap) cycles the camera through living ninja and samurai.
- **Debug (off by default, never online):** Settings has two switches. *Show AI samurai state* puts a `!` (aware of a ninja) or `?` (lost one or suspects someone) over each bot samurai (#91). *Commands panel* adds a `DBG` button (and the backtick key) that lists the rows of `data/debug.json`: spawn civilians, kill nearest, full HP, reveal everyone, speed, route jump, +1 charge (#118).
- **Advanced options (#173):** the menu's *Advanced options* card edits tunables and ability / item rows as JSON (`{"tunables":{"samurai_walk_speed":3.5},"abilities":{"yell":{"cooldown_s":60}}}`), with Apply, Export, Import and Reset. Only existing keys with the same type are accepted (numbers within ±10000) and the whole data set is re-validated before it applies. Saved in the browser and used for every round.

## v1.3 additions (#251-#273)
- **Ninja kit**: attack, dodge and three items out of nine (kunai, disguise, smoke, grapple, noisemaker, whistle, caltrops, rope trap, fake chat). Charges show as pips.
- **Samurai**: new Check ability (reveals a disguised ninja within 3.5 tiles for 10 s).
- **World**: smaller village (20x6 cells), 100 civilians, house variety with back doors and gaps, props from `data/props.json` (solid and cover flags), rare dogs that bark at ninja.
- **Events** (all tunables, 0 disables): civilian chat and shouts, a one-time civilian blockade, target stops at houses, noisemakers that also draw the target. Code: `events.js`.
- **Balance**: see `specs/decisions.md` (2026-12-21); harness gate passes (ninja 53 %, median 233 s).
