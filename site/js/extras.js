// MyNextUpgrade extras: "where to go next" stops, enchant picks and stat priority.
// Pure functions (no DOM at import) so the static BiS page builder can use them in Node too.
import { SLOT_LABEL, STAT_LABEL } from './engine.js';
import { raidZones } from './planner.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// ---------- where an item comes from, as a place you can travel to ----------
// kind: quest | vendor | crafted | dungeon | raid | world | rep | pvp | random
const KIND = {
  quest:   {label: 'Quest reward', sure: true,  effort: 1.0, order: 0},
  vendor:  {label: 'Vendor',       sure: true,  effort: 1.0, order: 1},
  crafted: {label: 'Crafted',      sure: true,  effort: 1.4, order: 2},
  dungeon: {label: 'Dungeon drop', sure: false, effort: 2.0, order: 3},
  rep:     {label: 'Reputation',   sure: true,  effort: 3.0, order: 4},
  raid:    {label: 'Raid drop',    sure: false, effort: 4.0, order: 5},
  world:   {label: 'Rare drop',    sure: false, effort: 3.0, order: 6},
  pvp:     {label: 'PvP reward',   sure: true,  effort: 3.0, order: 7},
  random:  {label: 'Random drop',  sure: false, effort: 5.0, order: 8},
};
export const KIND_INFO = KIND;
const bucketOf = (s, item) => s.k === 'drop' ? (s.d === 2 ? 'raid' : s.d === 1 ? 'dungeon' : 'world') : (s.k === 'quest' && raidZones().has((s.t || '').split(' - ').pop())) ? 'raid' : (s.k === 'vendor' && item.src.some(x => x.k === 'pvp')) ? 'pvp' : (s.k === 'quest' || s.k === 'vendor') ? 'world' : s.k;
function parse(s, item) {
  const t = s.t || '';
  const body = t.slice(t.indexOf(':') + 1).trim();
  const dash = body.lastIndexOf(' - ');
  const who = dash > 0 ? body.slice(0, dash) : body, where = dash > 0 ? body.slice(dash + 3) : '';
  if (s.k === 'drop') {
    if (s.d === 2) return {kind: 'raid', place: where || who, what: who};
    if (s.d === 1) return {kind: 'dungeon', place: where || who, what: who === 'Trash' ? 'any trash mob' : who};
    if (!where || /world drop/i.test(who)) return {kind: 'random', place: 'Random world drops', what: 'any mob of the right level'};
    return {kind: 'world', place: where, what: who};
  }
  if (s.k === 'quest' && raidZones().has(where)) return {kind: 'raid', place: where, what: 'raid quest “' + who + '”'};
  if (s.k === 'quest') return {kind: 'quest', place: where || 'Quests', what: 'quest “' + who + '”'};
  if (s.k === 'vendor' && item?.src.some(x => x.k === 'pvp')) return {kind: 'pvp', place: 'PvP rewards', what: 'PvP quartermaster ' + who};
  if (s.k === 'vendor') return {kind: 'vendor', place: where || 'Vendors', what: 'sold by ' + who};
  if (s.k === 'crafted') return {kind: 'crafted', place: body + ' (crafted)', what: 'made with ' + body + ', or bought from a crafter'};
  if (s.k === 'rep') return {kind: 'rep', place: body.replace(/\s*\(.*\)$/, ''), what: body};
  if (s.k === 'pvp') return {kind: 'pvp', place: 'PvP rewards', what: 'PvP vendor'};
  return {kind: 'random', place: 'Other', what: t};
}
// The easiest source of an item among the source types you ticked (and your faction).
export function placeOf(item, faction, sources) {
  if (item.fromBlizzard) return null;
  let src = (item.src || []).filter(s => !s.f || !faction || s.f === faction || s.k === 'rep');
  if (sources) { const ok = src.filter(s => sources.has(bucketOf(s, item))); if (ok.length) src = ok; }
  if (!src.length) return {kind: 'random', place: 'Random world drops', what: 'source not listed (often a world drop)'};
  return src.map(x => parse(x, item)).sort((a, b) => KIND[a.kind].order - KIND[b.kind].order)[0];
}

// Group the upgrade picks by where you go to get them, easiest big wins first.
export function stops(picks, faction, sources, baseEp) {
  const map = new Map();
  for (const p of picks) {
    const items = p.weapons ? p.items.filter(x => x.item).map(x => ({slot: x.slot, item: x.item})) : [{slot: p.slot, item: p.item}];
    const share = items.length ? Math.max(p.gain, 0) / items.length : 0;
    for (const x of items) {
      const pl = placeOf(x.item, faction, sources); if (!pl) continue;
      const key = pl.place;
      if (!map.has(key)) map.set(key, {place: pl.place, kinds: new Set(), rows: [], gain: 0, big: 0});
      const st = map.get(key);
      st.kinds.add(pl.kind); st.rows.push({...x, label: p.label, what: pl.what, kind: pl.kind}); st.gain += share; if (p.label === 'big') st.big++;
    }
  }
  const out = [...map.values()].map(st => {
    const effort = Math.min(...[...st.kinds].map(k => KIND[k].effort));
    const sure = [...st.kinds].every(k => KIND[k].sure);
    const value = (st.gain / Math.max(baseEp || 1, 1e-6)) + st.rows.length * 0.004;
    return {...st, kinds: [...st.kinds], effort, sure, score: value / effort};
  });
  out.sort((a, b) => b.score - a.score || b.rows.length - a.rows.length);
  return {ranked: out.filter(s => !s.kinds.includes('random') || s.kinds.length > 1), loose: out.filter(s => s.kinds.length === 1 && s.kinds[0] === 'random')};
}

// ---------- stat priority ----------
// Stats that matter for each role. Spell penetration is left out on purpose: no spec looks for it on gear,
// and its per-point weight is high only because so little of it exists on items.
const ROLE_STATS = {
  healer:   ['HealingPower', 'MP5', 'Spirit', 'Intellect', 'CritRating', 'HasteRating'],
  caster:   ['SpellDamage', 'HitRating', 'CritRating', 'HasteRating', 'Intellect', 'Spirit', 'MP5', 'ShadowDamage', 'FireDamage', 'FrostDamage', 'NatureDamage', 'ArcaneDamage', 'HolyDamage'],
  physical: ['Strength', 'Agility', 'AttackPower', 'RangedAttackPower', 'HitRating', 'ExpertiseRating', 'CritRating', 'HasteRating', 'ArmorPenetration', 'Intellect', 'SpellDamage', 'MP5'],
  tank:     ['Stamina', 'DefenseRating', 'DodgeRating', 'ParryRating', 'BlockRating', 'BlockValue', 'Strength', 'Agility', 'HitRating', 'ExpertiseRating', 'CritRating', 'AttackPower', 'SpellDamage'],
};
const CAPPED = new Set(['HitRating', 'ExpertiseRating']);
export function specRole(prof) {
  const s = prof.stats || {}, key = prof.spec?.key || '';
  if (/protection/.test(key) || (s.DefenseRating || 0) > 0) return 'tank';
  if ((s.HealingPower || 0) > 0 && !/shadow|balance|feral|retribution|enhancement/.test(key)) return 'healer';
  if ((s.SpellDamage || 0) > 0 && !/enhancement|retribution/.test(key)) return 'caster';
  return 'physical';
}
export function priority(prof, n = 7) {
  const st = prof.stats || {}, role = specRole(prof);
  const allow = ROLE_STATS[role];
  let w = Object.entries(st).filter(([k, v]) => v > 0 && allow.includes(k));
  const top = Math.max(...w.map(x => x[1]), 1e-9);
  w = w.filter(([, v]) => v >= top * 0.12).sort((a, b) => b[1] - a[1]).slice(0, n);
  const base = Math.max(...w.map(x => x[1]), 1e-9);
  const rows = w.map(([k, v]) => ({k, label: STAT_LABEL[k] || k, rel: v / base, capped: CAPPED.has(k)}));
  const pseudo = [['MainHandDps', 'main-hand weapon damage'], ['RangedDps', 'ranged weapon damage'], ['OffHandDps', 'off-hand weapon damage']].filter(([k]) => prof.pseudo?.[k] > 0);
  return {rows, role, skippedPen: (st.SpellPiercing || 0) > 0, pseudo: pseudo.map(x => x[1])};
}
export function priorityHtml(prof) {
  const p = priority(prof);
  return '<ol class="prio">' + p.rows.map(r => '<li><span class="pbar" style="--w:' + Math.max(8, Math.round(r.rel * 100)) + '%"></span><span class="pl">' + esc(r.label[0].toUpperCase() + r.label.slice(1)) + (r.capped ? ' <small class="go">valuable up to the cap</small>' : '') + '</span></li>').join('') + '</ol>'
    + (p.pseudo.length ? '<p class="tiny muted">Weapon damage also counts (' + esc(p.pseudo.join(', ')) + ').</p>' : '')
    + (p.skippedPen ? '<p class="tiny muted">Spell penetration is left out: it only helps against resistant enemies and is rarely worth gearing for.</p>' : '');
}

// ---------- enchants ----------
// Which enchant types fit a slot, given the item in it and your weapon setup.
const SLOT_TYPE = {HEAD: [1], NECK: [2], SHOULDER: [3], BACK: [4], CHEST: [5], WRIST: [6], HANDS: [7], LEGS: [9], FEET: [10]};
function fits(en, slot, item, setup) {
  const types = [en.t, ...(en.xt || [])];
  if (SLOT_TYPE[slot]) return SLOT_TYPE[slot].some(t => types.includes(t)) && !en.et;
  if (slot === 'MAIN_HAND') { if (en.t !== 13) return false; if (en.et === 1) return item.h === 4; return !en.et; }
  if (slot === 'OFF_HAND') {
    if (en.t !== 13) return false;
    if (setup === 'shield') return en.et === 2;
    if (setup === 'held') return en.et === 5;
    if (setup === 'dual') return !en.et;
    return false;
  }
  if (slot === 'RANGED') return en.t === 14 && item.t === 14 && [2, 3, 18, 26].includes(item.r || 0);
  return false;
}
function withEnchant(item, en) {
  const s = {...(item.s || {})};
  for (const [k, v] of Object.entries(en.s || {})) s[k] = (s[k] || 0) + v;
  const out = {...item, s};
  if (en.wd && item.dps && item.sp) out.dps = item.dps + en.wd / item.sp;
  const fx = (en.fx || []).filter(f => f.s && Object.keys(f.s).length && f.ppm && f.dur).map(f => ({name: f.name, dur: f.dur, s: f.s, ppm: f.ppm}));
  if (fx.length) out.fx = [...(item.fx || []), ...fx];
  return out;
}
// Best enchants per slot of a set, valued inside the whole set (so hit caps still apply).
// Below 60 only enchants whose formula level (from WoWSims) is at or under your level are offered; unknown levels are left out.
export function enchantPicks(engine, enchants, set, prof, {classId, setup, level = 60}, per = 2) {
  const base = engine.score(set, prof).ep;
  const out = [];
  for (const slot of ['HEAD', 'SHOULDER', 'BACK', 'CHEST', 'WRIST', 'HANDS', 'LEGS', 'FEET', 'MAIN_HAND', 'OFF_HAND', 'RANGED']) {
    const item = set[slot]; if (!item) continue;
    const rows = [];
    for (const en of enchants) {
      if (en.c && !en.c.includes(classId)) continue;
      if (level < 60 && !(en.lv && en.lv <= level)) continue;
      if (!fits(en, slot, item, setup)) continue;
      const g = {...set, [slot]: withEnchant(item, en)};
      const d = engine.score(g, prof).ep - base;
      const unvalued = !!en.proc || (en.fx || []).some(f => !(f.s && Object.keys(f.s).length && f.ppm));
      if (d > 1e-9) rows.push({en, gain: d, unvalued});
      else if (unvalued && !en.s) rows.push({en, gain: 0, unvalued});
    }
    rows.sort((a, b) => b.gain - a.gain);
    const seen = new Set(); const pick = [];
    for (const r of rows) { if (r.gain <= 0 || seen.has(r.en.n)) continue; seen.add(r.en.n); pick.push(r); if (pick.length >= per) break; }
    if (pick.length) out.push({slot, item, rows: pick, base});
  }
  return out;
}
export function enchantSource(en, faction) {
  const s = (en.src || []).filter(x => !x.f || !faction || x.f === faction);
  if (!s.length) return /^Enchant /.test(en.n) ? 'Enchanting: ask an enchanter' : 'Source not listed';
  const formula = /^Enchant /.test(en.n) && s[0].k !== 'crafted' ? 'Formula: ' : '';
  return formula + s[0].t + (s.length > 1 ? ' · +' + (s.length - 1) + ' more' : '');
}
export const enchantShort = en => en.n.replace(/^Enchant (2H Weapon|Weapon|Off-Hand|Shield|Bracer|Chest|Cloak|Gloves|Boots|Necklace) - /, '');
export { SLOT_LABEL };
