// Weapon setup test: node tools/test_weapons.mjs [live-character.json]
// For every class, spec, level and weapon setup, checks that
//   - the 2H setup only ever uses two-handers/staves in the main hand and nothing in the off hand,
//   - 1H setups (shield, off-hand, dual wield) only ever use one-handers in the main hand,
//   - shields / held off-hands / dual-wield off-hands match the setup,
// in the best set, the +5/+10 previews, the setup comparison, the picks, the fallbacks and the slot rankings.
// Also checks items that come only from Blizzard data (not in our database) get the right handedness from inventory_type.
import fs from 'node:fs';
import { Engine, gearFromBlizzard } from '../site/js/engine.js';
import { Planner, setupsFor } from '../site/js/planner.js';
globalThis.performance ??= { now: () => Date.now() };
const L = n => JSON.parse(fs.readFileSync(new URL('../site/data/' + n + '.json', import.meta.url)));
const e = new Engine({items: L('items'), specs: L('specs'), races: L('races'), sets: L('sets'), meta: L('meta')});
const p = new Planner(e);
let fails = 0, checks = 0;
const fail = msg => { fails++; if (fails <= 40) console.log('FAIL', msg); };
const tag = i => i ? i.n + ' (t' + i.t + ' h' + i.h + ' w' + i.w + ')' : '-';
function checkWeapon(i, setup, slot, where) {
  if (!i) return;
  checks++;
  const two = i.t === 13 && i.h === 4;
  if (slot === 'MAIN_HAND') {
    if (setup === 'two' && !two) fail(where + ': 2H setup has a one-hander in main hand: ' + tag(i));
    if (setup !== 'two' && two) fail(where + ': ' + setup + ' setup has a two-hander in main hand: ' + tag(i));
    if (i.t !== 13) fail(where + ': main hand is not a weapon: ' + tag(i));
  }
  if (slot === 'OFF_HAND') {
    if (setup === 'two') fail(where + ': 2H setup has an off-hand: ' + tag(i));
    if (setup === 'shield' && i.w !== 7) fail(where + ': shield setup off-hand is not a shield: ' + tag(i));
    if (setup === 'held' && i.w !== 5) fail(where + ': off-hand setup has a non-held off-hand: ' + tag(i));
    if (setup === 'dual' && (two || i.w === 7 || i.w === 5)) fail(where + ': dual wield off-hand is not a one-hand weapon: ' + tag(i));
  }
}

// Blizzard-only weapons: build them the way the site does, from Blizzard's inventory_type.
const blzWeapon = (id, name, inv, slot, sub) => ({item: {id}, slot: {type: slot}, name, quality: {type: 'RARE'}, inventory_type: {type: inv}, item_class: {id: 2}, item_subclass: {id: sub}, weapon: {dps: {value: 20}}, stats: [{type: {type: 'STRENGTH'}, value: 10}]});
const blzCases = [
  ['TWOHWEAPON', 'MAIN_HAND', 5, 13, 4], ['WEAPON', 'MAIN_HAND', 4, 13, 2], ['WEAPONMAINHAND', 'MAIN_HAND', 0, 13, 1],
  ['WEAPON', 'OFF_HAND', 7, 13, 2], ['SHIELD', 'OFF_HAND', 6, 13, 3], ['HOLDABLE', 'OFF_HAND', 0, 13, 3],
];
for (const [inv, slot, sub, t, h] of blzCases) {
  const {gear} = gearFromBlizzard(e, {equipped_items: [blzWeapon(999900 + sub + inv.length, 'Blizzard-only ' + inv, inv, slot, sub)]});
  const it = gear[slot]; checks++;
  if (!it || it.t !== t || it.h !== h) fail('Blizzard-only ' + inv + ' in ' + slot + ' mapped to ' + tag(it) + ', expected t' + t + ' h' + h);
}
// A Blizzard-only one-hander worn in main hand must not survive into a 2H best set, and a Blizzard-only two-hander must be kept.
{
  const one = gearFromBlizzard(e, {equipped_items: [blzWeapon(999901, 'Blizzard-only One-Hander', 'WEAPONMAINHAND', 'MAIN_HAND', 4)]}).gear;
  const two = gearFromBlizzard(e, {equipped_items: [blzWeapon(999902, 'Blizzard-only Two-Hander', 'TWOHWEAPON', 'MAIN_HAND', 4)]}).gear;
  const prof = e.profile('shaman/enhancement', 0, 'dwarf');
  const ctx = {classId: 7, level: 24, faction: 1, sources: new Set(['dungeon','world','crafted']), armor: 'nocloth', owned: new Set(), setup: 'two'};
  const r1 = p.bestSet(one, prof, ctx).set.MAIN_HAND; checks++;
  if (r1 && r1.id === 999901) fail('Blizzard-only one-hander kept in the 2H best set');
  const r2 = p.bestSet(two, prof, ctx).set.MAIN_HAND; checks++;
  if (!r2 || !(r2.t === 13 && r2.h === 4)) fail('2H best set with a Blizzard-only two-hander worn is not a two-hander (got ' + tag(r2) + ')');
  // With no sources ticked, the worn Blizzard-only two-hander must be kept (it is two-handed).
  const r3 = p.bestSet(two, prof, {...ctx, sources: new Set()}).set.MAIN_HAND; checks++;
  if (!r3 || r3.id !== 999902) fail('worn Blizzard-only two-hander dropped from the 2H set (got ' + tag(r3) + ')');
  const r4 = p.bestSet(one, prof, {...ctx, sources: new Set()}).set.MAIN_HAND; checks++;
  if (r4 && r4.id === 999901) fail('worn Blizzard-only one-hander kept in the 2H set');
  // 1H setups must not keep a worn Blizzard-only two-hander in main hand.
  for (const s of ['shield', 'held']) { const r5 = p.bestSet(two, prof, {...ctx, setup: s}).set.MAIN_HAND; checks++; if (r5 && r5.t === 13 && r5.h === 4) fail(s + ' setup kept a two-hander: ' + tag(r5)); }
}

const liveFile = process.argv[2];
const liveGear = liveFile ? gearFromBlizzard(e, JSON.parse(fs.readFileSync(liveFile)).equipment).gear : null;
const ALL = new Set(['dungeon','world','crafted','raid','rep','pvp']);
let cases = 0;
for (const c of e.classList()) for (const sp of c.specs) for (const lv of [10, 20, 24, 35, 45, 60]) {
  const races = [e.racesFor(1, c.id)[0], e.racesFor(2, c.id)[0]].filter(Boolean);
  for (const race of races) for (const s of setupsFor(c.id, lv)) {
    const gears = [['empty', {}]];
    if (liveGear && c.id === 7) gears.push(['live', liveGear]);
    for (const [gname, gear] of gears) for (const srcs of [new Set(['dungeon','world','crafted']), ALL]) {
      cases++;
      const ctx = {classId: c.id, level: lv, faction: race.faction, sources: srcs, armor: 'any', owned: new Set(), setup: s};
      const prof = e.profile(sp.key, 0, race.key);
      const where = [sp.key, race.key, 'lvl ' + lv, s, gname].join(' ');
      const a = p.analyze(gear, prof, ctx);
      for (const slot of ['MAIN_HAND', 'OFF_HAND']) checkWeapon(a.best.set[slot], s, slot, where + ' best set');
      for (const su of a.setups) { checkWeapon(su.mh, su.setup, 'MAIN_HAND', where + ' setup compare'); checkWeapon(su.oh, su.setup, 'OFF_HAND', where + ' setup compare'); }
      for (const k of a.picks) {
        if (k.weapons) {
          for (const x of k.items) checkWeapon(x.item, s, x.slot, where + ' pick');
          for (const x of k.alts || []) checkWeapon(x.item, s, 'MAIN_HAND', where + ' fallback');
        } else {
          for (const x of k.alts || []) if (x.item.t === 13) checkWeapon(x.item, s, k.slot, where + ' fallback');
        }
      }
      for (const r of a.rankings) {
        const slot = r.label === 'Main hand' ? 'MAIN_HAND' : r.label === 'Off hand' ? 'OFF_HAND' : null;
        if (slot) for (const row of r.rows) checkWeapon(row.item, s, slot, where + ' ranking');
        if (s === 'two' && r.label === 'Off hand') fail(where + ': off-hand ranking shown for 2H setup');
      }
      for (const add of [5, 10]) if (lv + add <= 60) {
        const b = p.bestSet(gear, prof, {...ctx, level: lv + add}).set;
        for (const slot of ['MAIN_HAND', 'OFF_HAND']) checkWeapon(b[slot], s, slot, where + ' +' + add);
      }
    }
  }
}
console.log('cases', cases, 'weapon checks', checks, 'fails', fails);
process.exit(fails ? 1 : 0);
