// Usage: node scripts/test-speech.mjs — who hears whom, speech noise and chat delivery (#22, #21).
import { T, data } from './sim.mjs';
import { setupRound } from '../round.js';
import { hearing, speak, cleanText } from '../speech.js';
import { noiseMarked, heardNoise, emitNoise } from '../noise.js';
import { HostPlay } from '../online.js';
const res = [], t = (n, r) => res.push([n, !!r]);
const world = () => { const w = setupRound(data, { seed: 'talk', players: 8, humans: [{ id: 'host', name: 'Hana', role: 'ninja' }, { id: 'n', name: 'Ken', role: 'ninja' }, { id: 's', name: 'Yuki', role: 'samurai' }, { id: 'z', name: 'Aki', role: 'samurai' }] }); w.online = true; const by = p => w.entities.find(e => e.peer === p); return { w, h: w.player, n: by('n'), s: by('s'), z: by('z') }; };
const at = (e, x) => { e.x = x; e.y = 40; };
{ const { w, h, n, s, z } = world(); at(h, 40); at(n, 51); at(s, 63); at(z, 100); const hear = (a, b) => hearing(w, a, a, b) > 0;
  t('ninja hear each other within 12', hear(h, n) && (at(n, 53), !hear(h, n))); at(n, 51); t('samurai speak and hear at 24', hear(h, s) && hear(s, h) && (at(s, 65), !hear(h, s) && !hear(s, h))); at(s, 63); t('out of range is silent', !hear(z, h) && !hear(h, z));
  at(n, 41); const near = hearing(w, h, h, n); at(n, 46); const mid = hearing(w, h, h, n); at(n, 51); const far = hearing(w, h, h, n); t('volume drops with distance', near === 1 && mid < near && far < mid && far > 0);
  speak(w, s, T.chat_noise_s); speak(w, n, T.chat_noise_s); t('samurai speech marks them to ninja', noiseMarked(w, h, s)); t('ninja speech never marks them to samurai', !noiseMarked(w, s, n) && !noiseMarked(w, z, n)); t('...nor to other ninja, and samurai do not mark each other', !noiseMarked(w, h, n) && (at(z, 64), !noiseMarked(w, z, s)));
  emitNoise(w, s, 'combat'); t('talking does not hide a louder noise', heardNoise(w, h, s).r === 24); w.time += T.chat_noise_s + 0.1; t('the mark ends after chat_noise_s', !noiseMarked(w, h, s)); }
{ const { w, h, n, s } = world(); at(h, 40); at(n, 42); at(s, 44); n.alive = false; t('the living never hear the dead', hearing(w, h, h, n) === 0); t('the dead hear the living around the one they watch', hearing(w, n, h, s) > 0 && (at(s, 90), hearing(w, n, h, s) === 0)); s.alive = false; t('the dead hear each other anywhere', hearing(w, n, h, s) === 1); h.alive = true; w.winner = { team: 'ninja' }; t('after the round everyone hears everyone', hearing(w, h, h, n) === 1); }
{ const { w, h, n, s, z } = world(), sent = [], play = new HostPlay({ send: (p, m) => sent.push([p, m]), quick() {} }, w, 1); at(h, 40); at(n, 45); at(s, 60); at(z, 100); const to = () => sent.splice(0).map(x => x[0]).sort().join();
  const own = play.say('host', ' hello \n there '); t('a line goes to those in earshot, cleaned', own.text === 'hello there' && own.me && to() === 'n,s'); const l = play.say('z', 'far away'); t('the speaker sees their own line, nobody out of range does', l === null && to() === 'z');
  play.say('n', 'psst'); const got = sent.splice(0); t('a line carries a name but no place or role', got.every(([, m]) => Object.keys(m).sort().join() === 'dead,g,me,name,t,text')); let n2 = 0; for (let i = 0; i < 20; i++) if (play.say('host', 'x' + i)) n2++; t('flooding is cut off', n2 <= T.chat_burst); sent.length = 0;
  t('empty, foreign and unknown lines are ignored', play.say('s', '   ') === null && play.say('s', { a: 1 }) === null && play.say('nobody', 'hi') === null && !sent.length); t('long lines are cut', cleanText(T, 'x'.repeat(999)).length === T.chat_max_len);
  n.alive = false; play.say('n', 'boo'); t('a dead player reaches only the dead', to() === 'n'); }
for (const [n, r] of res) console.log(r ? 'PASS' : 'FAIL', n);
process.exit(res.every(x => x[1]) ? 0 : 1);
