# Decisions (append-only)

Newest at the bottom. Never edit an old entry; add a new one that supersedes it.

| Date | Decision | Why | Supersedes |
|---|---|---|---|
| 2026-12-07 | Stack: vanilla JS + canvas, WebRTC | Fits DDGD template and Pages; browser voice is native; mobile is just a URL | |
| 2026-12-07 | Networking: host-player P2P plus bots (Easy/Normal/Hard) filling empty slots | No game server to run; bots let small lobbies play | |
| 2026-12-07 | Lobby cap 8; aim 5N:3S; at least 2 per team; never 2× ninja | Each side needs a partner to be fun | |
| 2026-12-07 | Death means spectating, with a global "X killed Y" announcement | Rounds are short | |
| 2026-12-07 | Win: target dies or all samurai dead (ninja); target reaches B or all ninja dead (samurai); no hard timer | The target's walk (3–5 min) is the timer | |
| 2026-12-07 | HP: ninja 4, samurai 8 (slow regen), target 4+2N (1 HP/30 s), civilian 1. Damage: ninja sword 2, samurai sword 3, kunai 1 | Samurai win 1v1; two ninja beat one samurai | |
| 2026-12-07 | +1 dmg to a marked ninja from samurai; +1 backstab for everyone; friendly fire on | Replaces "one hit one kill". A marked ninja dies in one hit. Three ninja ganging up on a samurai is fine | Original brief's "one hit one kill" |
| 2026-12-07 | Samurai auto-block while stationary and facing the attack | Gives kunai and frontal attacks a counter | |
| 2026-12-07 | Disguise clears mark and ping, but takes a 5 s channel (rooted, progress bar visible to all) | Strong escape with a clear risk | |
| 2026-12-07 | Yell cooldown 2 min, used on a hit or a miss | | |
| 2026-12-07 | Ninja killing a civilian (sword or kunai): 10 s ping plus nearby civilians flee | Stops ninja killing everything to find targets | |
| 2026-12-08 | Samurai killing a samurai counts as a civilian strike (seppuku on the 2nd) | Friendly fire has a cost | |
| 2026-12-07 | MVP biome: Village | Exercises every core system | |
| 2026-12-08 | Fog: outside your cone you see the map only, no units | Terrain stays readable; people are revealed by sight or noise | |
| 2026-12-08 | Noise radii (units = body widths): ninja/civilian run 8, samurai walk 8, samurai run 20, river 20, underbrush 12, combat 24. Combat also pings everyone | Original values doubled; all are tunables | |
| 2026-12-08 | Civilians make ninja-type noise and can be noise-marked; a noise mark fades 1 s after the sound stops | Noise alone can't separate ninja from civilians | |
| 2026-12-08 | Procgen: seeded JSON chunks placed along a generated road | Data-driven and tunable | |
| 2026-12-08 | Voice: proximity with falloff, and talking makes noise. Speak/hear range 12; samurai 24 | Ninja must stay quiet; samurai coordinate further | |
| 2026-12-08 | Speaking never noise-marks a ninja to samurai (samurai still hear the voice) | Innate ninja trait; otherwise the samurai's 24-unit hearing would expose ninja too easily | Partly 2026-12-08 voice entry |
| 2026-12-08 | Lobby: host shares a room code or link; no matchmaking server | No hosting to run | |
| 2026-12-08 | Village: ~30 civilians looping routine waypoints between chunk points | Enough cover without overloading mobile | |
| 2026-12-08 | Route: seed picks A and B; road links them; route visible to all | | |
| 2026-12-08 | Interiors: outsiders see the roof and can't see in unless a door is open; insiders see the room plus outside through doors and windows | | |
| 2026-12-08 | Loadout: 3 random types from 5, 3 charges each (both tunable) | Clarifies the brief's "3x of 3 types" | |
| 2026-12-08 | Samurai speech noise-marks them to ninja | Costs them for their bigger voice range | |
| 2026-12-08 | Ninja can drop from roofs and branches anywhere; landing makes noise (8) | | |
| 2026-12-08 | MVP covers everything specced: bots, P2P online, mobile controls, proximity voice, Village | Dan's call | |
| 2026-12-08 | Stage plan: 1 offline core (approved, #1), 2 online and voice (#16), 3 content and polish (#25) | Controls token cost per session | Single all-features MVP |
| 2026-12-08 | Signalling: a Cloudflare Worker on the free tier | Own the uptime; no third-party broker limits | |
| 2026-12-08 | Text chat is proximity-based like voice; a sent message counts as speech-noise for 2 s; typing is silent | Keeps parity with voice | |
| 2026-12-08 | Target speed 0.6× ninja walk; route length tuned for a 3–5 min walk | | |
| 2026-12-08 | Look: ink-wash muted (paper beige, charcoal, one red accent) | | |
| 2026-12-08 | Data layer: `data.js` loads and validates `data/*.json`; strings naming a tunables key resolve to its value; `scripts/validate-data.mjs` checks it | Changing a number needs no code edit | |
| 2026-12-08 | Speeds (walk 4, run 7, samurai run 6 / sprint 9 body-widths per s) and view ranges (20 / 14) are placeholders | README gives none; tune in playtest | |
| 2026-12-08 | Village = 28×8 grid of 16-tile chunks; road is a west→east staircase (A and B rows from seed); buildings only beside the road with doors toward it (two rows: `house_north`, `house_south`) | Simplest generator that meets "same seed, same village"; avoids chunk rotation | |
| 2026-12-08 | Route 448–688 tiles ≈ 3.1–4.8 min at target speed 2.4 tiles/s (verified over 200 seeds) | Fits the 3–5 min intent | |
| 2026-12-08 | #3 shows the whole village fitted to screen as a debug view, so it is tiny at 390 px wide; camera comes with #4 | Keeps one issue per PR | |
| 2026-12-08 | Desktop keys: WASD/arrows walk, Shift run, E climb at a ladder, Space drop from a roof (drop emits a `landing` noise event for #7). Samurai sprint after 0.6 s straight; a >20° turn resets it; ninja never slow on turns | Meets #4; all values are tunables | |
| 2026-12-08 | #4 is keyboard only; touch controls are #5, so the 390 px view renders but cannot move yet | One issue per PR | |
| 2026-12-08 | Fixed `house_north` door y (12→11) so the door sits in the wall ring | Door was outside the walls | |
| 2026-12-08 | Controls: touch drag on left 60% moves (drag under 70 px walks, over runs); double-tap right side attacks; bottom bar tap icon then tap target. Desktop adds F/click attack and 1-9 slots. All thresholds are tunables | | |
| 2026-12-08 | Civilians: 30 on routine waypoint loops (chunk waypoints plus road points), pause 1-4 s, skip a waypoint when stuck; flee 6 s on scare (kill, Clear Area with 0-2 s random delay); gather at lures. Built before #6 because fog needs other units. Adds world.js (entities) and render.js | | |
| 2026-12-08 | Vision: units seen only inside cone, range and line of sight (ninja 180°/20, samurai 135°/14, roof viewers look over walls). Doors auto-open while anyone is within 2.5 tiles; closed doors block sight. Windows not modelled (doors only). Target always shown to everyone | | |
| 2026-12-08 | Noise: footsteps by unit data (ninja/civilian walk silent, run r8; samurai walk r8, sprint r20); one-shot events (landing, combat) via entity events; mark shows while within the source's radius and for 1 s after it stops; combat pings the emitter to all. Rings in-world, arrows at the screen edge when off-screen. Underbrush and river exist as data only (no terrain in Village) | | |
| 2026-12-08 | Target: walks the route at 0.6x ninja walk (4.5 min on the default seed); hp 4+2N; cowers 5 s when combat noise is within 24 tiles; orders stop / move / go (go resumes); after a move it walks back to its route point before continuing; regenerates 1 HP/30 s. Arrival = within 1.5 tiles of B. Always visible to everyone | | |
| 2026-12-08 | Combat: sword sweep by arc and range from data (ninja 60°/1.5, samurai 120°/2), 0.6 s swing cooldown; backstab = attacker more than 120° behind victim facing; samurai blocks (0 dmg) only while stationary and facing within 60°, so two ninja win by flanking; kills push to the feed; ninja civilian kill pings 10 s and scares nearby civilians; 2nd samurai strike = seppuku | | |
| 2026-12-08 | Status set to live with a `shots` block: game starts on load, frames walk the ninja east between captures | Carousel needs gameplay frames | |
| 2026-12-08 | Abilities: Yell needs a visible target within 20 tiles; a ninja is marked 30 s (shown to samurai), a civilian does nothing; cooldown applies on hit or miss. Direct target: tap ground = move, tap target = stop, tap again = resume, ignored while cowering, range 30. Clear area is instant (radius 12, delay up to 2 s). Seppuku was added in #10 | | |
| 2026-12-08 | Consumables: loadout of 3 distinct types x 3 charges (tunables); smoke 5 s cloud radius 4 outlines units and hides marks/indicators/target sense; grapple to the nearest roof within 10, blocked indoors; noisemaker thrown up to 12 tiles, lures civilians 15 s; kunai 1 dmg straight, blocked by a still samurai or swiped mid-swing, wasted from a roof; disguise 5 s rooted channel with visible bar, new look, clears mark and ping | | |
| 2026-12-08 | Rounds: team split 4-8 players per the README table (5N:3S at 8), human plus bots, chosen or random role; win checks (target dead / all samurai dead = ninja; target at B / all ninja dead = samurai); dead players spectate teammates (Tab, click or double-tap cycles); feed shows the last 4 lines for 6 s; menu with role, players, seed; result screen with play again or menu. URL params (?seed=&role=&players=) skip the menu. Bots stand idle until #14 | | |
| 2026-12-08 | Bots (Easy): see only their own cone. Ninja bots blend in on civilian routines and run to kill the target if they see it. Samurai bots hold a ring around the target, scan ±34°, attack only visible people who are pinged, marked or mid-swing (plus anyone near a target that was hurt in the last 6 s). Ninja now start spread along the route (20-80%), samurai with the target at A; with everyone near A the target died in 7 s. FINDING: 6 of 6 bot-only 8-player rounds are ninja wins in under 2 min, so Easy samurai are weak; tune bot_* tunables in playtest | | |
| 2026-12-08 | HUD: HP bar and samurai strikes top-left, cooldown fill and seconds or charges on the bar, settings (SFX and music volume stored in localStorage, audio itself is #28) with the hotkey list, opened by the gear, overlay scrolls in short landscape. `node scripts/test-all.mjs` runs every check | | |
| 2026-12-09 | Balance harness: `node scripts/balance.mjs` runs headless bot-only rounds (flags --rounds --seeds --players --tier) and prints win %, median/p10 length, <60 s share, win causes and a PASS/FAIL gate (tunables `gate_*`: each side 40-60 %, median 180-240 s, <10 % under 60 s). Shared setup moved to `scripts/sim.mjs`. BASELINE (20 rounds x 4/6/8 players, Easy): ninja 97 %, median 81 s, 33 % under 60 s, 97 % end by target kill. GATE FAIL, as expected before 1.5a rules | Every 1.5a rules PR appends its result row from this tool | |
| 2026-12-09 | #50: units get a `samurai_immune` data flag (target has it); samurai sweeps skip such units, ninja still hurt it. Balance (50 rounds x 4/6/8, Easy): ninja 43 % / samurai 57 %, median 157 s, 1 % under 60 s, causes: all ninja dead 44 %, target killed 43 %, reached B 13 %. By size: 4p ninja 12 %, 6p ninja 76 %, 8p ninja 42 %. GATE FAIL (median under 180 s; per-size swing) | Baseline 97 % ninja was mostly samurai killing their own target | #105 baseline |
| 2026-12-09 | #51 hotkeys: reproduced in Chromium. Fixed (1) Shift+digit never selected a slot (`e.key` is "!"), now physical `e.code` so Shift and non-QWERTY work; (2) Space was swallowed while typing the seed; (3) keys fired behind the open settings overlay. Keys now ignored while typing in a field or any overlay is open; climb/drop presses are consumed even during a channel. No logic change, so no balance run. Verified by Playwright script at desktop and 390x844 touch (bar tap OK, no sideways scroll); no DOM test added to test-all (needs a browser) | Hotkey list says 1-9 now to match the code | |
| 2026-12-09 | #101 interact: one E key (and a touch button, shown only when an action exists) runs the best context action: climb at a ladder, drop on a roof. Priority is `interact_priority` in tunables (drop before climb); step() takes `interact` instead of climb/drop. Space no longer drops (it is freed for #52). Touch had no climb or drop before; the new round button sits bottom-right above the bar. Checked at desktop and 390x844 touch, no sideways scroll. No balance change expected, not rerun | | 2026-12-08 desktop keys entry (Space drop, E climb) |
