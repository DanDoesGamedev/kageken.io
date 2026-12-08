// Entry point. Convention: content lives in data/*.json, logic lives here (or in modules beside it).
import { loadData } from './data.js';
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const data = await loadData();
const tunables = data.tunables;

function resize() {
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
}
addEventListener('resize', resize);
resize();

function frame() {
  ctx.fillStyle = tunables.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = tunables.ink;
  ctx.font = `${28 * devicePixelRatio}px system-ui`;
  ctx.textAlign = 'center';
  ctx.fillText('Kageken', canvas.width / 2, canvas.height / 2);
  ctx.fillStyle = tunables.accent;
  ctx.font = `${14 * devicePixelRatio}px system-ui`;
  ctx.fillText(`${Object.keys(data.units).length} units · ${Object.keys(data.chunks).length} chunks loaded`, canvas.width / 2, canvas.height / 2 + 28 * devicePixelRatio);
  requestAnimationFrame(frame);
}
frame();
