// MyNextUpgrade planner: builds the best whole set for a character, compares weapon setups as packages,
// and produces the upgrade list, slot rankings, level previews and unlocks. Uses the Engine for scoring.
import { SLOTS, SLOT_LABEL, CLASSES, STAT_LABEL } from './engine.js';

export const LEFT = ['HEAD', 'NECK', 'SHOULDER', 'BACK', 'CHEST', 'WRIST'];
export const RIGHT = ['HANDS', 'WAIST', 'LEGS', 'FEET', 'FINGER_1', 'FINGER_2', 'TRINKET_1', 'TRINKET_2'];
export const WEAPON_ROW = ['MAIN_HAND', 'OFF_HAND', 'RANGED'];
const SLOT_GROUP = {HEAD:'HEAD',NECK:'NECK',SHOULDER:'SHOULDER',BACK:'BACK',CHEST:'CHEST',WRIST:'WRIST',HANDS:'HANDS',WAIST:'WAIST',LEGS:'LEGS',FEET:'FEET',FINGER_1:'FINGER',FINGER_2:'FINGER',TRINKET_1:'TRINKET',TRINKET_2:'TRINKET',MAIN_HAND:'MAIN_HAND',OFF_HAND:'OFF_HAND',RANGED:'RANGED'};
const TYPE_GROUP = {1:'HEAD',2:'NECK',3:'SHOULDER',4:'BACK',5:'CHEST',6:'WRIST',7:'HANDS',8:'WAIST',9:'LEGS',10:'FEET',11:'FINGER',12:'TRINKET',14:'RANGED'};
const ARMOR_TYPES = new Set([1, 3, 5, 6, 7, 8, 9, 10]); // item types that have cloth/leather/mail/plate
const PAIR = {FINGER_1:'FINGER_2',FINGER_2:'FINGER_1',TRINKET_1:'TRINKET_2',TRINKET_2:'TRINKET_1'};
export const ARMOR_NAME = {1:'cloth',2:'leather',3:'mail',4:'plate'};

// Weapon setups. Each is scored as a whole package (main hand + off hand together).
export const SETUPS = {
  two:    {label: 'Two-hand or staff', short: '2H'},
  shield: {label: 'One-hand + shield', short: '1H + shield'},
  held:   {label: 'One-hand + off-hand', short: '1H + off-hand'},
  dual:   {label: 'Dual wield', short: 'Dual wield'},
};
// Dual Wield is learned at level 20 by warriors and hunters (rogues have it from the start), as in Classic.
const DUAL_AT = {1: 20, 3: 20, 4: 1};
export function setupsFor(classId, level) {
  const c = CLASSES[classId]; if (!c) return [];
  const out = [];
  if (c.two.length) out.push('two');
  if (c.shield) out.push('shield');
  if (c.frill) out.push('held');
  if (c.dw && level >= (DUAL_AT[classId] || 1)) out.push('dual');
  return out;
}
export function dualAt(classId) { return CLASSES[classId]?.dw ? (DUAL_AT[classId] || 1) : null; }
// Handedness. h: 1 = Main Hand (one-hand), 2 = One-Hand, 3 = Off Hand, 4 = Two-Hand (wowsims HandType, checked against Wowhead for all 1,358 weapons).
// A weapon whose handedness is unknown is never offered as a two-hander.
const isWeapon = i => !!i && i.t === 13;
const isTwo = i => isWeapon(i) && i.h === 4;
const isShield = i => isWeapon(i) && i.w === 7;
const isHeld = i => isWeapon(i) && i.w === 5;
const isOneWeapon = i => isWeapon(i) && (i.h === 1 || i.h === 2) && i.w !== 7 && i.w !== 5;
// Does a worn/kept item fit the chosen setup?
export function fitsSetup(i, slot, setup) {
  if (!i) return true;
  if (slot === 'MAIN_HAND') return setup === 'two' ? isTwo(i) : !isTwo(i);
  if (slot === 'OFF_HAND') {
    if (setup === 'two') return false;
    return setup === 'shield' ? isShield(i) : setup === 'held' ? isHeld(i) : isWeapon(i) && !isTwo(i) && !isShield(i) && !isHeld(i);
  }
  return true;
}
export function setupOfGear(gear, classId, level) {
  const ok = setupsFor(classId, level);
  const mh = gear.MAIN_HAND, oh = gear.OFF_HAND;
  let s = null;
  if (mh && isTwo(mh)) s = 'two';
  else if (oh && isShield(oh)) s = 'shield';
  else if (oh && isHeld(oh)) s = 'held';
  else if (oh && oh.t === 13) s = 'dual';
  if (s && ok.includes(s)) return s;
  return ok[0] || 'two';
}

// Where an item comes from, in the buckets the page lets you tick.
export const SOURCES = [
  ['dungeon', 'Dungeons'], ['world', 'Quests, vendors and world'], ['crafted', 'Crafting'],
  ['raid', 'Raids'], ['rep', 'Reputation'], ['pvp', 'PvP'],
];
// Zones that are raids (from raid drops), so quests handed in inside a raid count as raid gear.
const RAID_ZONES = new Set();
const zoneOf = s => { const i = (s.t || '').lastIndexOf(' - '); return i > 0 ? s.t.slice(i + 3) : ''; };
export const raidZones = () => RAID_ZONES;
export function learnRaidZones(items) { for (const it of items) for (const s of it.src || []) if (s.k === 'drop' && s.d === 2) { const z = zoneOf(s); if (z) RAID_ZONES.add(z); } return RAID_ZONES; }
export function buckets(item) {
  if (item.q === 5) return ['raid']; // legendaries come from raid content
  if (!item.src?.length) return ['world'];
  const b = new Set();
  // PvP rewards that are also listed as a battleground quest or a battleground reputation/vendor are still PvP only,
  // unless the item also drops from a dungeon/raid/world mob or is crafted.
  const pvpReward = item.src.some(s => s.k === 'pvp');
  const otherLoot = item.src.some(s => s.k === 'drop' || s.k === 'crafted');
  if (pvpReward && !otherLoot) return ['pvp'];
  for (const s of item.src) {
    if (s.k === 'drop') b.add(s.d === 2 ? 'raid' : s.d === 1 ? 'dungeon' : 'world');
    else if (s.k === 'quest' && RAID_ZONES.has(zoneOf(s))) b.add('raid'); // raid quests (tier tokens, AQ/Naxx rewards) count as raid gear
    else if (s.k === 'vendor' && item.src.some(x => x.k === 'pvp')) b.add('pvp'); // PvP quartermasters
    else if (s.k === 'quest' || s.k === 'vendor') b.add('world');
    else if (s.k === 'crafted') b.add('crafted');
    else if (s.k === 'rep') b.add('rep');
    else if (s.k === 'pvp') b.add('pvp');
    else b.add('world');
  }
  return [...b];
}
export function sourceText(item, faction) {
  if (item.fromBlizzard) return 'Read from Blizzard (stats only)';
  const s = (item.src || []).filter(x => !x.f || !faction || x.f === faction);
  if (!s.length) return item.src?.length ? item.src[0].t : 'Source not listed (often a world drop)';
  return s[0].t + (s.length > 1 ? ' · +' + (s.length - 1) + ' more' : '');
}

export class Planner {
  constructor(engine) { this.e = engine; this.poolCache = new Map(); learnRaidZones(engine.items.values ? engine.items.values() : engine.items); }

  maxArmor(classId, level) { const c = CLASSES[classId]; return (c.armor40 && level >= 40) ? c.armor40 : Math.max(...c.armor); }
  armorOk(item, ctx) {
    if (!ARMOR_TYPES.has(item.t) || !item.a) return true;
    const top = this.maxArmor(ctx.classId, ctx.level);
    if (ctx.armor === 'type') return item.a === top;
    if (ctx.armor === 'nocloth') return top === 1 || item.a > 1;
    return true;
  }
  // All items for one slot group that this character can use and get at this level, before source/setup filters.
  basePool(group, ctx) {
    const key = [group, ctx.classId, ctx.level, ctx.faction].join('|');
    if (this.poolCache.has(key)) return this.poolCache.get(key);
    const c = CLASSES[ctx.classId];
    const ectx = {classId: ctx.classId, level: ctx.level, faction: ctx.faction, noReqSlack: 5};
    const out = this.e.all.filter(i => {
      let g = i.t === 13 ? ((isShield(i) || isHeld(i) || i.h === 3) ? 'OFF_HAND' : 'MAIN_HAND') : TYPE_GROUP[i.t];
      const ok = g === group || (group === 'OFF_HAND' && c.dw && i.t === 13 && i.h === 2);
      return ok && this.e.usable(i, ectx) && this.e.reachable(i, ectx);
    });
    this.poolCache.set(key, out);
    return out;
  }
  pool(slot, ctx) {
    const group = SLOT_GROUP[slot];
    let p = this.basePool(group, ctx).filter(i => this.armorOk(i, ctx) && (ctx.owned.has(i.id) || (buckets(i).some(b => ctx.sources.has(b)) && (ctx.unknown || !!i.src?.length))));
    if (slot === 'MAIN_HAND') p = p.filter(i => ctx.setup === 'two' ? isTwo(i) : !isTwo(i));
    if (slot === 'OFF_HAND') {
      if (ctx.setup === 'two') return [];
      p = p.filter(ctx.setup === 'shield' ? isShield : ctx.setup === 'held' ? isHeld : isOneWeapon);
    }
    return p;
  }
  put(gear, slot, item) {
    const g = {...gear};
    if (item) { const o = PAIR[slot]; if (o && g[o] && g[o].id === item.id && item.u) return null; }
    if (item && PAIR[slot] && item.u && this.wornUnique && this.wornUnique.has(item.id)) {
      // Unique-equipped and already worn in the other ring/trinket slot: it can stay there, but not be "got" again.
      const wornHere = this.wornGear && this.wornGear[slot]?.id === item.id;
      if (!wornHere) return null;
    }
    g[slot] = item || undefined;
    return g;
  }
  sc(gear, prof) { return this.e.score(gear, prof).ep; }

  // Best whole set for a context: coordinate ascent over slots (handles hit caps and set bonuses).
  bestSet(gear, prof, ctx) {
    this.wornGear = gear; this.wornUnique = new Set(SLOTS.map(s => gear[s]).filter(i => i && i.u).map(i => i.id));
    let set = {};
    for (const s of SLOTS) set[s] = gear[s];
    // Weapons must fit the chosen setup.
    for (const s of ['MAIN_HAND', 'OFF_HAND']) if (!fitsSetup(set[s], s, ctx.setup)) set[s] = undefined;
    // Drop worn items the level box no longer allows (planning down) - keep them otherwise.
    for (const s of SLOTS) { const it = set[s]; if (it && !it.fromBlizzard && it.rl > ctx.level) set[s] = undefined; }
    const pools = {}; for (const s of SLOTS) pools[s] = this.pool(s, ctx);
    let cur = this.sc(set, prof);
    for (let pass = 0; pass < 4; pass++) {
      let changed = false;
      for (const s of SLOTS) {
        let best = null, bestEp = cur;
        for (const it of pools[s]) {
          if (set[s] && set[s].id === it.id) continue;
          const g = this.put(set, s, it); if (!g) continue;
          const ep = this.sc(g, prof);
          if (ep > bestEp + 1e-9) { bestEp = ep; best = g; }
        }
        if (best) { set = best; cur = bestEp; changed = true; }
      }
      if (!changed) break;
    }
    // Weapon package pass: try every main hand with the best off hand for it (helps when a pair beats two good singles).
    if (ctx.setup !== 'two') {
      for (const mh of pools.MAIN_HAND) {
        let g = this.put(set, 'MAIN_HAND', mh), ep = this.sc(g, prof);
        for (const oh of pools.OFF_HAND) { const g2 = this.put(g, 'OFF_HAND', oh); const e2 = this.sc(g2, prof); if (e2 > ep) { ep = e2; g = g2; } }
        if (ep > cur + 1e-9) { set = g; cur = ep; }
      }
    }
    // Final guard: the result must match the chosen weapon setup.
    for (const s of ['MAIN_HAND', 'OFF_HAND']) if (!fitsSetup(set[s], s, ctx.setup)) set[s] = undefined;
    return {set, ep: this.sc(set, prof)};
  }

  // Compare every allowed weapon setup as a whole package.
  compareSetups(gear, prof, ctx) {
    const out = [];
    for (const s of setupsFor(ctx.classId, ctx.level)) {
      const r = this.bestSet(gear, prof, {...ctx, setup: s});
      out.push({setup: s, ep: r.ep, mh: r.set.MAIN_HAND, oh: r.set.OFF_HAND, result: r});
    }
    out.sort((a, b) => b.ep - a.ep);
    return out;
  }

  why(oldIt, newIt, prof, baseTotals) {
    const diff = {};
    for (const [k, v] of Object.entries(newIt?.s || {})) diff[k] = (diff[k] || 0) + v;
    for (const [k, v] of Object.entries(oldIt?.s || {})) diff[k] = (diff[k] || 0) - v;
    const rows = Object.entries(diff).filter(([k, v]) => Math.abs(v) >= 1 && (prof.stats[k] || k === 'Stamina'))
      .map(([k, v]) => ({k, v, w: Math.abs(v * (prof.stats[k] || 0))})).sort((a, b) => b.w - a.w).slice(0, 5)
      .map(x => ({good: x.v > 0, text: (x.v > 0 ? '+' : '−') + Math.abs(Math.round(x.v)) + ' ' + (STAT_LABEL[x.k] || x.k)}));
    const dpsW = newIt?.t === 13 ? (prof.pseudo.MainHandDps || prof.pseudo.OffHandDps) : newIt?.t === 14 ? prof.pseudo.RangedDps : 0;
    if (dpsW && newIt.dps) rows.unshift({good: !oldIt?.dps || newIt.dps >= oldIt.dps, text: 'Weapon damage ' + (oldIt?.dps ? oldIt.dps.toFixed(1) + ' → ' : '') + newIt.dps.toFixed(1) + ' per second'});
    const hc = prof.caps.HitRating;
    if (hc && diff.HitRating > 0) {
      const cur = baseTotals.stats.HitRating || 0, cap = hc.breaks[0];
      rows.push({good: cur < cap, text: cur >= cap ? 'Its hit is wasted: you are already at the cap' : cur + diff.HitRating > cap ? 'Its hit takes you past the cap; only part counts' : 'All of its hit counts (you are under the cap)'});
    }
    for (const fx of newIt?.fx || []) rows.push({good: !!fx.s, text: fx.s ? 'Effect "' + fx.name + '" counted by average uptime' : 'Effect "' + fx.name + '" not counted'});
    if (!rows.length) rows.push({good: true, text: oldIt ? 'Small all-round stat gain' : 'Fills an empty slot'});
    return rows;
  }

  // Everything the page needs for one context.
  analyze(gear, prof, ctx) {
    const t0 = performance.now();
    const base = this.e.score(gear, prof);
    const setups = this.compareSetups(gear, prof, ctx);
    const best = setups.find(x => x.setup === ctx.setup)?.result || this.bestSet(gear, prof, ctx);
    const top = Math.max(best.ep, 1e-6);
    const slots = SLOTS.filter(s => !(s === 'OFF_HAND' && ctx.setup === 'two'));
    const done = slots.filter(s => (best.set[s]?.id ?? null) === (gear[s]?.id ?? null) && best.set[s]).length;
    const label = d => d <= 1e-9 ? 'set' : d / top >= 0.04 ? 'big' : d / top >= 0.015 ? 'up' : 'small';
    // Alternatives for a slot: best other items with the rest of the best set kept.
    const alts = (slot, chosen) => {
      const rows = [];
      for (const it of this.pool(slot, ctx)) {
        if (it.id === chosen?.id) continue;
        let g = this.put(best.set, slot, it); if (!g) continue;
        if (slot === 'MAIN_HAND' && ctx.setup !== 'two') { /* keep best off hand */ }
        rows.push({item: it, ep: this.sc(g, prof)});
      }
      rows.sort((a, b) => b.ep - a.ep);
      return rows.slice(0, 2).map(r => ({...r, behind: (best.ep - r.ep) / top}));
    };
    const picks = [];
    const handled = new Set();
    for (const s of slots) {
      if (handled.has(s)) continue;
      const want = best.set[s], have = gear[s];
      if (!want || (have && have.id === want.id)) continue;
      if (PAIR[s] && gear[PAIR[s]] && gear[PAIR[s]].id === want.id) continue; // already worn in the other ring/trinket slot
      if (s === 'MAIN_HAND' || s === 'OFF_HAND') {
        // Weapons as one package.
        const mhW = best.set.MAIN_HAND, ohW = best.set.OFF_HAND;
        const g = {...gear, MAIN_HAND: mhW, OFF_HAND: ohW};
        const d = this.sc(g, prof) - base.ep;
        const items = [];
        if (mhW && mhW.id !== gear.MAIN_HAND?.id) items.push({slot: 'MAIN_HAND', item: mhW, replaced: gear.MAIN_HAND || null});
        if (ohW && ohW.id !== gear.OFF_HAND?.id) items.push({slot: 'OFF_HAND', item: ohW, replaced: gear.OFF_HAND || null});
        if (ctx.setup === 'two' && gear.OFF_HAND) items.push({slot: 'OFF_HAND', item: null, replaced: gear.OFF_HAND});
        handled.add('MAIN_HAND'); handled.add('OFF_HAND');
        if (!items.filter(x => x.item).length) continue;
        const main = items.find(x => x.item);
        picks.push({slot: main.slot, weapons: true, items, item: main.item, replaced: main.replaced, gain: d, label: label(d),
          why: this.why(main.replaced, main.item, prof, base.totals), alts: alts(main.slot, main.item)});
        continue;
      }
      const g = this.put(gear, s, want) || {...gear, [s]: want};
      const d = this.sc(g, prof) - base.ep;
      picks.push({slot: s, item: want, replaced: have || null, gain: d, label: label(d), why: this.why(have, want, prof, base.totals), alts: alts(s, want)});
    }
    picks.sort((a, b) => b.gain - a.gain);
    // Slot rankings (BiS / Great within 1% / Good within 2.5% / Option), each item tried in the best set.
    const groups = [['HEAD'],['NECK'],['SHOULDER'],['BACK'],['CHEST'],['WRIST'],['HANDS'],['WAIST'],['LEGS'],['FEET'],['FINGER_1','FINGER_2'],['TRINKET_1','TRINKET_2'],['MAIN_HAND'],['OFF_HAND'],['RANGED']];
    const rankings = [];
    for (const gs of groups) {
      const s0 = gs[0];
      if (s0 === 'OFF_HAND' && ctx.setup === 'two') continue;
      const rows = [];
      for (const it of this.pool(s0, ctx)) {
        let bestEp = -Infinity, wearGain = -Infinity;
        for (const s of gs) {
          const g = this.put(best.set, s, it); if (g) bestEp = Math.max(bestEp, this.sc(g, prof));
          const g2 = this.put(gear, s, it); if (g2) wearGain = Math.max(wearGain, this.sc(g2, prof) - base.ep);
        }
        if (bestEp === -Infinity) continue;
        rows.push({item: it, ep: bestEp, gain: wearGain, worn: gs.some(s => gear[s]?.id === it.id), inSet: gs.some(s => best.set[s]?.id === it.id)});
      }
      rows.sort((a, b) => b.ep - a.ep || b.gain - a.gain);
      const topEp = rows.length ? rows[0].ep : 0;
      for (const r of rows) { const behind = (topEp - r.ep) / top; r.behind = behind; r.tier = behind <= 0.0005 ? 'BiS' : behind <= 0.01 ? 'Great' : behind <= 0.025 ? 'Good' : 'Option'; }
      rankings.push({slots: gs, label: gs.length > 1 ? (gs[0].startsWith('FINGER') ? 'Rings' : 'Trinkets') : SLOT_LABEL[s0], rows, worn: gs.map(s => gear[s]).filter(Boolean)});
    }
    const bestTotals = this.e.score(best.set, prof).totals;
    return {base, best, top, setups, picks, rankings, done, slotCount: slots.length, bestTotals, ms: Math.round(performance.now() - t0)};
  }
}
