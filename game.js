// Entry point. Convention: content lives in data/*.json, logic lives here (or in modules beside it).
import { loadData } from './data.js';
import { generateVillage } from './village.js';
import { makePlayer, step } from './player.js';
import { createInput } from './input.js';
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const data = await loadData();
const tunables = data.tunables;
const seed = new URLSearchParams(location.search).get('seed') ?? 'kageken';
const village = generateVillage(seed, data);
const role = new URLSearchParams(location.search).get('role') === 'samurai' ? 'samurai' : 'ninja';
const player = makePlayer(data.units[role], village);

// Camera: view_tiles tiles span the short screen side, centred on the player.
const cam = { s: 1 };
const toWorld = (px, py) => ({ x: player.x + (px * devicePixelRatio - canvas.width / 2) / cam.s, y: player.y + (py * devicePixelRatio - canvas.height / 2) / cam.s });
const input = createInput(canvas, tunables, toWorld);
// Bar slots come from the role's abilities (#11) and loadout (#12); until then show the role's list as placeholders.
input.setSlots((data.units[role].abilities ?? []).map(id => ({ id, label: data.abilities[id].name, needsTarget: id !== 'clear_area' })));
input.onSlot(s => console.debug('slot', s.id));
window.__kk = { player, village }; // debug/test hook

function resize() {
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
}
addEventListener('resize', resize);
resize();

// Camera follows the player; view_tiles tiles span the short screen side.
function drawVillage(v) {
  const s = cam.s = Math.min(canvas.width, canvas.height) / tunables.view_tiles;
  ctx.save();
  ctx.translate(canvas.width / 2 - player.x * s, canvas.height / 2 - player.y * s);
  ctx.scale(s, s);
  const S = v.chunkSize;
  ctx.fillStyle = '#d9cfb4';
  ctx.fillRect(0, 0, v.width, v.height);
  ctx.fillStyle = '#c8bb98';
  for (const c of v.cells) if (c.kind === 'road') ctx.fillRect(c.c * S, c.r * S + S / 2 - tunables.road_width / 2, S, tunables.road_width);
  // fill road corners/steps: draw vertical bridges between stacked road cells
  const road = new Set(v.cells.filter(c => c.kind === 'road').map(c => `${c.c},${c.r}`));
  for (const c of v.cells) if (c.kind === 'road' && road.has(`${c.c},${c.r + 1}`)) ctx.fillRect(c.c * S + S / 2 - tunables.road_width / 2, c.r * S + S / 2, tunables.road_width, S);
  for (const b of v.buildings) {
    ctx.fillStyle = tunables.ink; ctx.fillRect(...b.walls);
    ctx.fillStyle = '#6b5e4a'; ctx.fillRect(b.interior[0], b.interior[1], b.interior[2], b.interior[3]);
    ctx.fillStyle = tunables.accent; for (const d of b.doors) ctx.fillRect(d.x - 1, d.y, 2, 1);
    ctx.fillStyle = '#e8dfc8'; for (const l of b.ladders) ctx.fillRect(l.x, l.y, 1, 2);
  }
  ctx.strokeStyle = tunables.accent; ctx.lineWidth = 0.6; ctx.setLineDash([1.2, 1.2]);
  ctx.beginPath(); v.route.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = tunables.accent; ctx.font = '5px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('A', v.A.x + 3, v.A.y - 3); ctx.fillText('B', v.B.x - 3, v.B.y - 3);
  ctx.fillStyle = player.onRoof ? '#6b5e4a' : tunables.ink;
  ctx.beginPath(); ctx.arc(player.x, player.y, 0.5, 0, 7); ctx.fill();
  ctx.strokeStyle = tunables.accent; ctx.lineWidth = 0.15; ctx.beginPath();
  ctx.moveTo(player.x, player.y); ctx.lineTo(player.x + player.dir.x, player.y + player.dir.y); ctx.stroke();
  ctx.restore();
}

let last = performance.now();
function frame(now = last) {
  const dt = Math.min((now - last) / 1000, 0.1); last = now;
  const i = input.poll();
  step(player, { x: i.x, y: i.y, run: i.run, climb: input.consumeClimb(), drop: input.consumeDrop() }, dt, village, tunables);
  input.consumeAttack(); input.consumeTap(); player.events.length = 0; // attack and ability targets are handled from #10 and #11
  ctx.fillStyle = tunables.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawVillage(village);
  if (input.joy) { // touch stick
    const j = input.joy, d = devicePixelRatio; ctx.strokeStyle = tunables.ink; ctx.lineWidth = 2 * d; ctx.globalAlpha = 0.5;
    ctx.beginPath(); ctx.arc(j.ox * d, j.oy * d, tunables.touch_run_px * d, 0, 7); ctx.stroke();
    ctx.fillStyle = tunables.accent; ctx.beginPath(); ctx.arc(j.px * d, j.py * d, 16 * d, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
  }
  ctx.fillStyle = tunables.ink;
  ctx.font = `${12 * devicePixelRatio}px system-ui`;
  ctx.textAlign = 'right';
  ctx.fillText(`${role} · ${player.sprinting ? 'sprint' : player.speed ? (player.speed > data.units[role].walk_speed ? 'run' : 'walk') : 'idle'} · seed ${village.seed}`, canvas.width - 12 * devicePixelRatio, canvas.height - 12 * devicePixelRatio);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
