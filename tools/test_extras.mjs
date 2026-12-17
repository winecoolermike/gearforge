// node tools/test_extras.mjs
import fs from 'node:fs';
import { Engine, gearFromBlizzard } from '../site/js/engine.js';
import { Planner, setupsFor } from '../site/js/planner.js';
import { stops, enchantPicks, priority, enchantShort } from '../site/js/extras.js';
globalThis.performance ??= { now: () => Date.now() };
const L = n => JSON.parse(fs.readFileSync(new URL('../site/data/' + n + '.json', import.meta.url)));
const e = new Engine({items: L('items'), specs: L('specs'), races: L('races'), sets: L('sets'), meta: L('meta')});
const p = new Planner(e); const ench = L('enchants');
const live = L('mock-character'); const {gear} = gearFromBlizzard(e, live.equipment);
const rnames = {}; for (const it of L('items')) if (it.r) (rnames[it.r] ||= []).length < 2 && rnames[it.r].push(it.n); console.log('ranged types', JSON.stringify(rnames));
for (const [spec, lv, setup] of [['shaman/enhancement', 24, 'two'], ['shaman/elemental', 60, 'shield'], ['warrior/fury', 60, 'dual'], ['hunter/marksmanship', 60, 'two'], ['priest/holy', 60, 'held']]) {
  const cls = e.specByKey[spec].classId;
  const prof = e.profile(spec, 0, e.racesFor(1, cls)[0].key);
  const ctx = {classId: cls, level: lv, faction: 1, sources: new Set(['dungeon','world','crafted']), armor: 'nocloth', owned: new Set(), setup};
  const t0 = Date.now(); const a = p.analyze(cls === 7 ? gear : {}, prof, ctx);
  const st0 = stops(a.picks, 1, ctx.sources, a.base.ep); const st = st0.ranked; console.log('  loose', st0.loose.map(x=>x.rows.length));
  console.log(spec, lv, 'ms', Date.now() - t0, 'picks', a.picks.length, 'stops', st.length);
  for (const s of st.slice(0, 4)) console.log('   ', s.place, s.kinds.join('/'), s.rows.length, s.rows.map(r => r.item.n + ' [' + r.what + ']').join('; '));
  const t1 = Date.now(); const en = enchantPicks(e, ench, a.best.set, prof, {classId: cls, setup, level: lv});
  console.log('  enchants ms', Date.now() - t1, en.map(x => x.slot + ':' + x.rows.map(r => enchantShort(r.en)).join('/')).join(' | '));
  console.log('  prio', priority(prof).rows.map(r => r.label).join(' > '));
}
