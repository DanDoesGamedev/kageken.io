// Entry point. Convention: content lives in data/*.json, logic lives here (or in modules beside it).
import { loadData } from './data.js';
import { generateVillage } from './village.js';
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const data = await loadData();
const tunables = data.tunables;
const seed = new URLSearchParams(location.search).get('seed') ?? 'kageken';
const village = generateVillage(seed, data);

function resize() {
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
}
addEventListener('resize', resize);
resize();

// Whole village fitted to the screen (camera arrives with movement, #4).
function drawVillage(v) {
  const s = Math.min(canvas.width / v.width, canvas.height / v.height) * 0.95;
  ctx.save();
  ctx.translate((canvas.width - v.width * s) / 2, (canvas.height - v.height * s) / 2);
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
  ctx.restore();
}

function frame() {
  ctx.fillStyle = tunables.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawVillage(village);
  ctx.fillStyle = tunables.ink;
  ctx.font = `${12 * devicePixelRatio}px system-ui`;
  ctx.textAlign = 'right';
  ctx.fillText(`seed: ${village.seed} · route ${Math.round(village.routeLength)} tiles`, canvas.width - 12 * devicePixelRatio, canvas.height - 12 * devicePixelRatio);
  requestAnimationFrame(frame);
}
frame();
