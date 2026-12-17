// Planner smoke test: node tools/test_planner.mjs
import fs from 'node:fs';
import { Engine, gearFromBlizzard } from '../site/js/engine.js';
import { Planner, setupsFor, setupOfGear } from '../site/js/planner.js';
globalThis.performance ??= { now: () => Date.now() };
const L = n => JSON.parse(fs.readFileSync(new URL('../site/data/' + n + '.json', import.meta.url)));
const e = new Engine({items: L('items'), specs: L('specs'), races: L('races'), sets: L('sets'), meta: L('meta')});
const p = new Planner(e);
const live = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2])) : L('mock-character');
const {gear, unknown} = gearFromBlizzard(e, live.equipment);
const cls = live.profile.character_class.id, lvl = live.profile.level;
const base = {classId: cls, level: lvl, faction: 1, sources: new Set(['dungeon','world','crafted']), armor: 'nocloth', owned: new Set()};
for (const spec of ['shaman/elemental','shaman/enhancement']) {
  const prof = e.profile(spec, 0, 'dwarf');
  const setup = setupOfGear(gear, cls, lvl);
  const t0 = Date.now();
  const a = p.analyze(gear, prof, {...base, setup});
  console.log(spec, 'setup', setup, 'ms', Date.now() - t0, 'picks', a.picks.length, 'done', a.done + '/' + a.slotCount, 'setups', a.setups.map(s => s.setup + ':' + s.ep.toFixed(1) + ' ' + [s.mh?.n, s.oh?.n].join('+')).join(' | '));
  for (const k of a.picks.slice(0, 6)) console.log('  ', k.slot, k.label, k.item.n, '<-', k.replaced?.n, '|', k.why.map(w => w.text).join('; '), '| alts', k.alts.map(x => x.item.n).join(', '));
  console.log('  ranking sizes', a.rankings.map(r => r.label + ':' + r.rows.length).join(' '));
}
console.log('unknown', unknown);
// every class quick run at 60 and 20, all setups
let fails = 0;
for (const c of e.classList()) for (const sp of c.specs) for (const lv of [20, 60]) {
  const race = e.racesFor(null, c.id)[0];
  for (const s of setupsFor(c.id, lv)) {
    try { const a = p.analyze({}, e.profile(sp.key, 0, race.key), {...base, classId: c.id, level: lv, faction: race.faction, setup: s, sources: new Set(['dungeon','world','crafted','raid','rep','pvp'])});
      if (!a.picks.length) throw new Error('no picks');
    } catch (err) { fails++; console.log('FAIL', sp.key, lv, s, err.message); }
  }
}
console.log('fails', fails);
