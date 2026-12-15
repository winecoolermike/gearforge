import fs from 'node:fs';
import { Engine, gearFromBlizzard } from '../site/js/engine.js';
const L = n => JSON.parse(fs.readFileSync(new URL('../site/data/' + n + '.json', import.meta.url)));
const e = new Engine({items: L('items'), weights: L('weights'), sets: L('sets'), meta: L('meta')});
const m = L('mock-character');
for (const spec of ['shaman/elemental','shaman/enhancement','shaman/restoration']) {
  const prof = e.profile(spec);
  const {gear, unknown} = gearFromBlizzard(e, m.equipment);
  const t = Date.now();
  const a = e.analyze(gear, prof, {classId: 7, level: 21, faction: 1, noReqSlack: 10});
  console.log('==', spec, 'base', a.base.ep.toFixed(2), 'hit', a.base.totals.stats.HitRating||0, 'plan', (a.planGainPct*100).toFixed(1)+'%', Date.now()-t, 'ms', 'unknown', unknown.length);
  for (const p of a.picks.slice(0, 5)) console.log(' ', p.slot, p.item.id, p.item.n, (p.pct*100).toFixed(1)+'%', '|', p.reason.slice(0, 260));
  console.log('  rows per group', a.rankings.map(r => r.group + ':' + r.rows.length).join(' '));
  console.log('  sets active', JSON.stringify(a.base.totals.activeBonuses));
}
