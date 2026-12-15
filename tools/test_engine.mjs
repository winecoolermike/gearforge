// Engine smoke test for every class/spec/weight set and race: node tools/test_engine.mjs
import fs from 'node:fs';
import { Engine, gearFromBlizzard, CLASSES } from '../site/js/engine.js';
const L = n => JSON.parse(fs.readFileSync(new URL('../site/data/' + n + '.json', import.meta.url)));
const e = new Engine({items: L('items'), specs: L('specs'), races: L('races'), sets: L('sets'), meta: L('meta')});
const mock = L('mock-character');
let fails = 0, runs = 0;
const verbose = process.argv.includes('-v');
for (const c of e.classList()) {
  const races = e.racesFor(null, c.id);
  for (const sp of c.specs) {
    sp.weightSets.forEach((ws, wi) => {
      for (const race of races) {
        for (const level of [20, 60]) {
          runs++;
          try {
            const prof = e.profile(sp.key, wi, race.key);
            const a = e.analyze({}, prof, {classId: c.id, level, faction: race.faction, noReqSlack: 10});
            if (!a.picks.length) throw new Error('no picks');
            if (!isFinite(a.planEp)) throw new Error('bad score');
            // every pick must be usable by the class and race faction
            for (const p of a.picks) {
              if (!e.usable(p.item, {classId: c.id, level, faction: race.faction})) throw new Error('unusable pick ' + p.item.n);
              if (p.item.c && !p.item.c.includes(c.id)) throw new Error('class-restricted ' + p.item.n);
            }
            if ((verbose || race === races[0]) && level === 60 && (verbose || wi === 0))
              console.log((sp.key + ' [' + ws.source + '] ' + ws.name).padEnd(52), race.name.padEnd(20), 'L' + level, 'best', a.planEp.toFixed(0), '|', a.picks.slice(0, 3).map(p => p.slot + ':' + p.item.n).join(' ; '));
          } catch (err) { fails++; console.log('FAIL', sp.key, ws.name, race.name, level, err.message); }
        }
      }
    });
  }
}
// shaman sample (Dwarf) with elemental / enhancement / restoration
for (const k of ['shaman/elemental', 'shaman/enhancement', 'shaman/restoration']) {
  const prof = e.profile(k, 0, 'dwarf'); const {gear} = gearFromBlizzard(e, mock.equipment);
  const a = e.analyze(gear, prof, {classId: 7, level: 21, faction: 1, noReqSlack: 10});
  console.log('SAMPLE', k, 'base', a.base.ep.toFixed(1), 'hit', a.base.totals.stats.HitRating, '| top:', a.picks[0]?.item.n, '-', a.picks[0]?.reason.slice(0, 160));
}
// racial check: dwarf vs human hit cap effect for elemental
const pd = e.profile('warrior/arms', 0, 'dwarf'), ph = e.profile('warrior/arms', 0, 'human');
console.log('Dwarf base hit', pd.base.HitRating, 'Human spirit mult', e.profile('priest/holy', 0, 'human').stats.Spirit, 'vs', e.profile('priest/holy', 0, 'dwarf').stats.Spirit);
console.log('runs', runs, 'fails', fails);
