// MyNextUpgrade scoring engine. Plain ES module, no dependencies.
// Stat weights, items and set bonuses come from WoWSims Forever (MIT) via tools/extract_wowsims.py and tools/build_specs.py.
// Specs without WoWSims weights use documented fallback weights (source 'fallback'); see RESEARCH.md.

export const SLOTS = ['HEAD','NECK','SHOULDER','BACK','CHEST','WRIST','HANDS','WAIST','LEGS','FEET','FINGER_1','FINGER_2','TRINKET_1','TRINKET_2','MAIN_HAND','OFF_HAND','RANGED'];
export const SLOT_LABEL = {HEAD:'Head',NECK:'Neck',SHOULDER:'Shoulders',BACK:'Back',CHEST:'Chest',WRIST:'Wrists',HANDS:'Hands',WAIST:'Waist',LEGS:'Legs',FEET:'Feet',FINGER_1:'Ring 1',FINGER_2:'Ring 2',TRINKET_1:'Trinket 1',TRINKET_2:'Trinket 2',MAIN_HAND:'Main hand',OFF_HAND:'Off hand',RANGED:'Ranged / relic'};
// Groups we rank: rings and trinkets share one list each.
export const GROUPS = [['HEAD',['HEAD']],['NECK',['NECK']],['SHOULDER',['SHOULDER']],['BACK',['BACK']],['CHEST',['CHEST']],['WRIST',['WRIST']],['HANDS',['HANDS']],['WAIST',['WAIST']],['LEGS',['LEGS']],['FEET',['FEET']],['FINGER',['FINGER_1','FINGER_2']],['TRINKET',['TRINKET_1','TRINKET_2']],['MAIN_HAND',['MAIN_HAND']],['OFF_HAND',['OFF_HAND']],['RANGED',['RANGED']]];
const TYPE_GROUP = {1:'HEAD',2:'NECK',3:'SHOULDER',4:'BACK',5:'CHEST',6:'WRIST',7:'HANDS',8:'WAIST',9:'LEGS',10:'FEET',11:'FINGER',12:'TRINKET',14:'RANGED'};

// Weapon/armor enums from wowsims proto/common.proto
const W = {AXE:1,DAGGER:2,FIST:3,MACE:4,OFFHAND:5,POLEARM:6,SHIELD:7,STAFF:8,SWORD:9};
const H = {MAIN:1,ONE:2,OFF:3,TWO:4};
const R = {BOW:1,XBOW:2,GUN:3,THROWN:4,WAND:5,IDOL:6,LIBRAM:7,TOTEM:8,SIGIL:9};
// Class proficiencies for WoW Forever (see RESEARCH.md): mail/plate at level 40 (azeroth.wiki Forever armor guide),
// weapons per the Forever client skill table (METAMMO) + Blizzard class deep dives (rogue 1H axes; shaman 2H axes/maces baseline,
// shaman dual wield removed).
export const CLASSES = {
  1:{name:'Warrior',armor:[1,2,3],armor40:4,one:[W.AXE,W.MACE,W.SWORD,W.DAGGER,W.FIST],two:[W.AXE,W.MACE,W.SWORD,W.POLEARM,W.STAFF],shield:1,frill:0,dw:1,ranged:[R.BOW,R.XBOW,R.GUN,R.THROWN]},
  2:{name:'Paladin',armor:[1,2,3],armor40:4,one:[W.AXE,W.MACE,W.SWORD],two:[W.AXE,W.MACE,W.SWORD,W.POLEARM],shield:1,frill:0,dw:0,ranged:[R.LIBRAM]},
  3:{name:'Hunter',armor:[1,2],armor40:3,one:[W.AXE,W.SWORD,W.DAGGER,W.FIST],two:[W.AXE,W.SWORD,W.POLEARM,W.STAFF],shield:0,frill:0,dw:1,ranged:[R.BOW,R.XBOW,R.GUN,R.THROWN]},
  4:{name:'Rogue',armor:[1,2],one:[W.DAGGER,W.SWORD,W.MACE,W.FIST,W.AXE],two:[],shield:0,frill:0,dw:1,ranged:[R.BOW,R.XBOW,R.GUN,R.THROWN]},
  5:{name:'Priest',armor:[1],one:[W.MACE,W.DAGGER],two:[W.STAFF],shield:0,frill:1,dw:0,ranged:[R.WAND]},
  7:{name:'Shaman',armor:[1,2],armor40:3,one:[W.AXE,W.MACE,W.DAGGER,W.FIST],two:[W.AXE,W.MACE,W.STAFF],shield:1,frill:1,dw:0,ranged:[R.TOTEM]},
  8:{name:'Mage',armor:[1],one:[W.SWORD,W.DAGGER],two:[W.STAFF],shield:0,frill:1,dw:0,ranged:[R.WAND]},
  9:{name:'Warlock',armor:[1],one:[W.SWORD,W.DAGGER],two:[W.STAFF],shield:0,frill:1,dw:0,ranged:[R.WAND]},
  11:{name:'Druid',armor:[1,2],one:[W.MACE,W.DAGGER,W.FIST],two:[W.MACE,W.STAFF,W.POLEARM],shield:0,frill:1,dw:0,ranged:[R.IDOL]},
};
export const CLASS_KEY = {1:'warrior',2:'paladin',3:'hunter',4:'rogue',5:'priest',7:'shaman',8:'mage',9:'warlock',11:'druid'};


export const STAT_LABEL = {Strength:'Strength',Agility:'Agility',Stamina:'Stamina',Intellect:'Intellect',Spirit:'Spirit',HealingPower:'healing power',SpellDamage:'spell damage',ArcaneDamage:'arcane damage',FireDamage:'fire damage',FrostDamage:'frost damage',HolyDamage:'holy damage',NatureDamage:'nature damage',ShadowDamage:'shadow damage',SpellPiercing:'spell penetration',AttackPower:'attack power',RangedAttackPower:'ranged attack power',HitRating:'hit',CritRating:'crit',HasteRating:'haste',ArmorPenetration:'armor penetration',ExpertiseRating:'expertise',MP5:'mana every 5 sec',Armor:'armor',DefenseRating:'defense',PhysicalDamage:'weapon damage'};

// Value of a capped stat: full weight below the first break, then each post-cap EP per point (WoWSims softCapBreakpoints).
function capped(v, w, cap) {
  let ep = 0, prev = 0, rate = w;
  for (let i = 0; i < cap.breaks.length; i++) {
    const b = cap.breaks[i];
    if (v <= b) return ep + (v - prev) * rate;
    ep += (b - prev) * rate; prev = b; rate = cap.post[i] ?? 0;
  }
  return ep + (v - prev) * rate;
}

// Items in the WoWSims database that players cannot get (never added to the game). Kept short and documented.
// 17142 Shard of the Defiler: an unreleased legendary sword with no drop source.
export const UNOBTAINABLE = new Set([17142]);

export class Engine {
  constructor({items, specs, races, sets, meta}) {
    this.items = new Map(items.map(i => [i.id, i]));
    this.all = items; this.specs = specs; this.races = races.races; this.sets = sets; this.meta = meta;
    this.HIT = meta.mechanics.HIT_RATING_PER_HIT_PERCENT;
    this.specByKey = {}; for (const c of specs.classes) for (const sp of c.specs) this.specByKey[sp.key] = {...sp, classId: c.id};
  }
  classList() { return this.specs.classes; }
  specList(classId) { return this.specs.classes.find(c => c.id === classId)?.specs || []; }
  race(key) {
    const norm = v => String(v || '').toLowerCase().replace(/[^a-z]/g, '');
    const k = norm(key);
    return this.races.find(r => r.key === key) || this.races.find(r => norm(r.key) === k || norm(r.name) === k)
      || (k.length >= 4 ? this.races.find(r => k.startsWith(norm(r.key)) || norm(r.name).startsWith(k)) : undefined);
  }
  racesFor(faction, classId) { return this.races.filter(r => (!faction || r.faction === faction) && (!classId || r.classes.includes(classId))); }
  // Weight profile for a spec + weight set + race. Race multipliers scale the weights; race base stats are added to totals.
  profile(specKey, setIdx = 0, raceKey = null) {
    const sp = this.specByKey[specKey];
    const ws = sp.weightSets[Math.min(setIdx, sp.weightSets.length - 1)];
    const race = raceKey ? this.race(raceKey) : null;
    const stats = {...ws.stats};
    for (const [k, m] of Object.entries(race?.effects?.statMult || {})) if (stats[k]) stats[k] = stats[k] * m;
    return {stats, pseudo: ws.pseudo || {}, caps: ws.caps || {}, source: ws.source, presetName: ws.name, file: ws.file, line: ws.line,
      comment: ws.comment, derivation: ws.derivation, refs: ws.refs || [], base: race?.effects?.base || {}, race, spec: sp};
  }
  capFirst(prof, stat) { const c = prof.caps[stat]; return c ? c.breaks[0] : null; }

  // ---------- usability / availability ----------
  usable(item, ctx) {
    const c = CLASSES[ctx.classId]; if (!c) return false;
    if (item.c && !item.c.includes(ctx.classId)) return false;
    if (item.f && ctx.faction && item.f !== ctx.faction) return false;
    if (item.rs) return false; // random-suffix items: stats depend on the suffix, skipped in phase 1
    if (item.t >= 1 && item.t <= 10 || item.t === 4) {
      if (item.a && item.t !== 4) {
        const ok = c.armor.includes(item.a) || (c.armor40 && item.a <= c.armor40 && ctx.level >= 40);
        if (!ok) return false;
      }
    }
    if (item.t === 13) {
      const w = item.w, h = item.h;
      if (w === W.SHIELD) return !!c.shield;
      if (w === W.OFFHAND) return !!c.frill;
      if (h === H.TWO) return c.two.includes(w);
      return c.one.includes(w);
    }
    if (item.t === 14) return item.r ? c.ranged.includes(item.r) : false;
    return true;
  }
  reachable(item, ctx) {
    if (UNOBTAINABLE.has(item.id)) return false;
    // Faction: skip items whose every source is locked to the other faction.
    if (ctx.faction && item.src?.length && item.src.every(s => s.f && s.f !== ctx.faction)) return false;
    if (item.rl > 1) return item.rl <= ctx.level;
    // No real level requirement (WoWSims lists 0 or 1): keep items close to your level by item level.
    return item.il <= ctx.level + ctx.noReqSlack;
  }
  groupOf(item) {
    if (item.t === 13) {
      if (item.w === W.SHIELD || item.w === W.OFFHAND || item.h === H.OFF) return 'OFF_HAND';
      return 'MAIN_HAND';
    }
    return TYPE_GROUP[item.t];
  }
  candidates(groupKey, ctx) {
    const c = CLASSES[ctx.classId];
    return this.all.filter(i => {
      let g = this.groupOf(i);
      const okGroup = g === groupKey || (groupKey === 'OFF_HAND' && c.dw && i.t === 13 && i.h === H.ONE);
      return okGroup && this.usable(i, ctx) && this.reachable(i, ctx);
    });
  }

  // ---------- scoring ----------
  procStats(item, prof) {
    // ESTIMATE: stat buffs from procs / on-use effects averaged by uptime. Damage procs are not valued yet.
    const out = {}; const notes = [];
    for (const fx of item.fx || []) {
      if (!fx.s) { notes.push({name: fx.name, valued: false}); continue; }
      let up = 0;
      if (fx.cd) up = Math.min(1, fx.dur / fx.cd);
      else if (fx.ppm && (prof.pseudo.MainHandDps || prof.pseudo.RangedDps)) up = 1 - Math.exp(-fx.ppm * fx.dur / 60);
      if (!up) { notes.push({name: fx.name, valued: false}); continue; }
      for (const [k, v] of Object.entries(fx.s)) out[k] = (out[k] || 0) + v * up;
      notes.push({name: fx.name, valued: true, uptime: up});
    }
    return {stats: out, notes};
  }
  setTotals(gear, prof) {
    const stats = {}; let mh = 0, oh = 0, rg = 0; const setCount = {}; const seen = new Set();
    for (const slot of SLOTS) {
      const it = gear[slot]; if (!it) continue;
      for (const [k, v] of Object.entries(it.s || {})) stats[k] = (stats[k] || 0) + v;
      const ps = this.procStats(it, prof).stats;
      for (const [k, v] of Object.entries(ps)) stats[k] = (stats[k] || 0) + v;
      if (it.dps) { if (slot === 'MAIN_HAND') mh = it.dps; else if (slot === 'OFF_HAND') oh = it.dps; else if (slot === 'RANGED') rg = it.dps; }
      if (it.set && !seen.has(it.id)) { setCount[it.set] = (setCount[it.set] || 0) + 1; seen.add(it.id); }
    }
    const activeBonuses = [];
    for (const [sid, n] of Object.entries(setCount)) {
      const s = this.sets[sid];
      if (!s) { activeBonuses.push({set: sid, name: null, pieces: n, unknown: true}); continue; }
      for (const b of s.bonuses) if (n >= b.pieces) {
        activeBonuses.push({set: sid, name: s.name, pieces: b.pieces, text: b.text, valued: b.valued});
        if (b.valued) for (const [k, v] of Object.entries(b.stats)) stats[k] = (stats[k] || 0) + v;
      }
    }
    return {stats, mh, oh, rg, setCount, activeBonuses};
  }
  score(gear, prof) {
    const t = this.setTotals(gear, prof); const w = prof.stats; let ep = 0;
    for (const [k, v] of Object.entries(prof.base || {})) t.stats[k] = (t.stats[k] || 0) + v;
    for (const [k, v] of Object.entries(t.stats)) {
      if (!w[k]) continue;
      const cap = prof.caps[k];
      ep += cap ? capped(v, w[k], cap) : w[k] * v;
    }
    ep += (prof.pseudo.MainHandDps || 0) * t.mh + (prof.pseudo.OffHandDps || 0) * t.oh + (prof.pseudo.RangedDps || 0) * t.rg;
    return {ep, totals: t};
  }

  // Put an item into a gear copy, honouring 2H/off-hand rules. Returns null if not allowed.
  equip(gear, slot, item) {
    const g = {...gear};
    if (slot === 'MAIN_HAND' && item.h === H.TWO) { g.MAIN_HAND = item; delete g.OFF_HAND; return g; }
    if (slot === 'OFF_HAND' && g.MAIN_HAND && g.MAIN_HAND.h === H.TWO) return null;
    if ((slot === 'FINGER_1' || slot === 'FINGER_2' || slot === 'TRINKET_1' || slot === 'TRINKET_2')) {
      const other = {FINGER_1:'FINGER_2',FINGER_2:'FINGER_1',TRINKET_1:'TRINKET_2',TRINKET_2:'TRINKET_1'}[slot];
      if (g[other] && g[other].id === item.id && item.u) return null;
    }
    g[slot] = item; return g;
  }
  bestSwap(gear, groupKey, slots, item, prof, ctx) {
    let best = null;
    for (const slot of slots) {
      let g = this.equip(gear, slot, item);
      if (!g && slot === 'OFF_HAND') { // currently two-handed: pair with the best one-hander we can find
        const one = this.bestOneHander(gear, prof, ctx); if (!one) continue;
        g = this.equip({...gear, MAIN_HAND: one}, 'OFF_HAND', item); if (!g) continue;
        g._pairedWith = one;
      }
      if (!g) continue;
      const s = this.score(g, prof).ep;
      if (!best || s > best.ep) best = {ep: s, slot, gear: g};
    }
    return best;
  }
  bestOneHander(gear, prof, ctx) {
    if (this._oneCache) return this._oneCache;
    const c = this.candidates('MAIN_HAND', ctx).filter(i => i.h !== H.TWO);
    let best = null, bs = -1;
    for (const i of c) { const s = this.score({...gear, MAIN_HAND: i, OFF_HAND: undefined}, prof).ep; if (s > bs) { bs = s; best = i; } }
    return (this._oneCache = best);
  }

  // Full analysis: per-group rankings and greedy upgrade plan.
  analyze(gear, prof, ctx) {
    this._oneCache = null;
    const base = this.score(gear, prof); const denom = Math.max(base.ep, 1e-6);
    const rankings = [];
    for (const [gk, slots] of GROUPS) {
      const cands = this.candidates(gk, ctx);
      const rows = [];
      for (const it of cands) {
        const b = this.bestSwap(gear, gk, slots, it, prof, ctx); if (!b) continue;
        rows.push({item: it, ep: b.ep, gain: b.ep - base.ep, slot: b.slot, pairedWith: b.gear._pairedWith});
      }
      rows.sort((a, b) => b.ep - a.ep || b.item.il - a.item.il);
      const top = rows.length ? rows[0].ep : base.ep;
      for (const r of rows) {
        const behind = (top - r.ep) / denom;
        r.tier = behind <= 0.005 ? 'BiS' : behind <= 0.02 ? 'Great' : behind <= 0.05 ? 'Good' : 'Option';
        r.pct = r.gain / denom;
        r.worn = slots.some(s => gear[s] && gear[s].id === r.item.id);
      }
      rankings.push({group: gk, slots, rows});
    }
    // Upgrade list: one best pick per slot (rings/trinkets: up to two), each measured as a swap made today.
    const picks = [];
    let plan = {...gear};
    for (let pass = 0; pass < 20; pass++) {
      let bestPick = null;
      for (const rk of rankings) for (const r of rk.rows.slice(0, 40)) {
        const b = this.bestSwap(plan, rk.group, rk.slots, r.item, prof, ctx); if (!b) continue;
        const cur = this.score(plan, prof).ep;
        if (b.ep - cur > 1e-6 && (!bestPick || b.ep - cur > bestPick.d)) bestPick = {d: b.ep - cur, r, b};
      }
      if (!bestPick) break;
      plan = bestPick.b.gear; delete plan._pairedWith;
      const todayGear = this.equip(gear, bestPick.b.slot, bestPick.r.item) || bestPick.b.gear;
      const today = this.score(todayGear, prof).ep - base.ep;
      picks.push({item: bestPick.r.item, slot: bestPick.b.slot, gainToday: today, pct: today / denom, replaced: gear[bestPick.b.slot] || null, pairedWith: bestPick.b.gear._pairedWith});
    }
    picks.sort((a, b) => b.gainToday - a.gainToday);
    for (const p of picks) p.reason = this.reason(gear, p, prof, base);
    const planScore = this.score(plan, prof).ep;
    return {base, rankings, picks, plan, planEp: planScore, planGainPct: (planScore - base.ep) / denom};
  }

  // Plain-language reason for a pick.
  reason(gear, p, prof, base) {
    const old = p.replaced; const it = p.item; const parts = [];
    const diff = {};
    for (const [k, v] of Object.entries(it.s || {})) diff[k] = (diff[k] || 0) + v;
    for (const [k, v] of Object.entries(old?.s || {})) diff[k] = (diff[k] || 0) - v;
    const ranked = Object.entries(diff).filter(([k, v]) => prof.stats[k] && Math.abs(v) >= 1)
      .map(([k, v]) => ({k, v, ep: v * prof.stats[k]})).sort((a, b) => Math.abs(b.ep) - Math.abs(a.ep));
    const gains = ranked.filter(x => x.v > 0).slice(0, 3).map(x => '+' + Math.round(x.v) + ' ' + (STAT_LABEL[x.k] || x.k));
    const losses = ranked.filter(x => x.v < 0).slice(0, 2).map(x => Math.abs(Math.round(x.v)) + ' ' + (STAT_LABEL[x.k] || x.k));
    if (!old) parts.push('Fills your empty ' + SLOT_LABEL[p.slot].toLowerCase() + ' slot' + (gains.length ? ' with ' + gains.join(', ') : '') + '.');
    else {
      if (gains.length) parts.push('Gives ' + gains.join(', ') + ' over your ' + old.n + '.');
      if (losses.length) parts.push('You give up ' + losses.join(', ') + ', which is worth less to you.');
    }
    for (const [st, label] of [['HitRating', 'hit'], ['ExpertiseRating', 'expertise']]) {
      const c = prof.caps[st]; if (!(diff[st] > 0) || !c) continue;
      const cur = base.totals.stats[st] || 0, capR = c.breaks[0], pctTxt = (capR / 10) + '%';
      const after = c.post[0] ? 'worth less' : 'wasted';
      if (cur >= capR) parts.push('Its ' + label + ' is ' + after + ': you are already at the ' + pctTxt + ' cap' + (prof.race?.effects?.base?.[st] ? ' (your race counts toward it)' : '') + '.');
      else if (cur + diff[st] > capR) parts.push('Its ' + label + ' only partly counts: it takes you past the ' + pctTxt + ' cap.');
      else parts.push('You are under the ' + pctTxt + ' ' + label + ' cap, so all of its ' + label + ' counts.');
    }
    const dpsW = p.slot === 'MAIN_HAND' ? prof.pseudo.MainHandDps : p.slot === 'OFF_HAND' ? prof.pseudo.OffHandDps : p.slot === 'RANGED' ? prof.pseudo.RangedDps : 0;
    if (dpsW && it.dps) parts.push('Weapon damage per second goes ' + (old?.dps ? 'from ' + old.dps.toFixed(1) + ' to ' : 'to ') + it.dps.toFixed(1) + ', which matters a lot for your spec.');
    if (it.h === 4 && gear.OFF_HAND) parts.push('Two-handed: it replaces your off-hand too, and that is already counted.');
    if (p.pairedWith) parts.push('You use a two-hander now, so this assumes a one-hander next to it: ' + p.pairedWith.n + '.');
    if (it.set && this.sets[it.set]) {
      const s = this.sets[it.set]; const have = Object.values(gear).filter(g => g && g.set === it.set && g.id !== old?.id).length + 1;
      const b = s.bonuses.find(b => b.pieces === have);
      if (b) parts.push('Part of ' + s.name + ': with it you wear ' + have + ' pieces' + (b.valued ? ' and get "' + b.text.replace(/\.$/, '') + '" (counted).' : ' and unlock "' + b.text.replace(/\.$/, '') + '" (not counted in the score yet).'));
      else parts.push('Part of the ' + s.name + ' set (' + have + ' worn with it).');
    }
    if (old?.set && old.set !== it.set && this.sets[old.set]) parts.push('Swapping it out breaks part of your ' + this.sets[old.set].name + ' set; that loss is already counted.');
    const pn = this.procStats(it, prof).notes;
    for (const n of pn) parts.push(n.valued ? 'Effect "' + n.name + '" is counted at about ' + Math.round(n.uptime * 100) + '% uptime (estimate).' : 'Effect "' + n.name + '" is not counted in the score yet.');
    if (it.rl <= 1) parts.push('No level requirement.');
    if (it.src?.length) parts.push('Get it from ' + it.src[0].t + '.');
    return parts.join(' ');
  }
}

// Map a Blizzard equipment response to engine gear.
// Every equipped item keeps Blizzard's own name (with its random suffix), quality, slot, inventory type and stats.
// Items in our database add what Blizzard does not send: icon, source, set, procs, unique flag and weapon type.
// Items not in our database (random-suffix or new) are built from Blizzard's data alone and scored from those stats.
const BLZ_STAT = {STRENGTH:'Strength',AGILITY:'Agility',STAMINA:'Stamina',INTELLECT:'Intellect',SPIRIT:'Spirit',ARMOR:'Armor',ATTACK_POWER:'AttackPower',SPELL_POWER:'SpellDamage',SPELL_DAMAGE_DONE:'SpellDamage',BONUS_HEALING:'HealingPower',CRIT_RATING:'CritRating',HIT_RATING:'HitRating',HASTE_RATING:'HasteRating',MANA_REGENERATION:'MP5',EXPERTISE_RATING:'ExpertiseRating',DEFENSE_SKILL_RATING:'DefenseRating',DODGE_RATING:'DodgeRating',PARRY_RATING:'ParryRating',BLOCK_RATING:'BlockRating',ARMOR_PENETRATION_RATING:'ArmorPenetration',SPELL_PENETRATION:'SpellPiercing'};
const BLZ_QUALITY = {POOR:0, COMMON:1, UNCOMMON:2, RARE:3, EPIC:4, LEGENDARY:5, ARTIFACT:6, HEIRLOOM:7};
// Blizzard inventory_type -> wowsims item type (t) and hand type (h).
const BLZ_INV = {HEAD:[1],NECK:[2],SHOULDER:[3],CLOAK:[4],CHEST:[5],ROBE:[5],WRIST:[6],HAND:[7],WAIST:[8],LEGS:[9],FEET:[10],FINGER:[11],TRINKET:[12],RANGED:[14],RANGEDRIGHT:[14],THROWN:[14],RELIC:[14],
  TWOHWEAPON:[13,4],WEAPON:[13,2],WEAPONMAINHAND:[13,1],WEAPONOFFHAND:[13,3],SHIELD:[13,3],HOLDABLE:[13,3]};
const BLZ_SLOT_TYPE = {HEAD:1,NECK:2,SHOULDER:3,BACK:4,CHEST:5,WRIST:6,HANDS:7,WAIST:8,LEGS:9,FEET:10,FINGER_1:11,FINGER_2:11,TRINKET_1:12,TRINKET_2:12,RANGED:14};
// Weapon subclass ids (item class 2) -> wowsims weapon type.
const BLZ_WEAPON_W = {0:1,1:1,2:2,3:3,4:4,5:4,6:6,7:9,8:9,10:8,13:3,15:2,18:2,19:5,20:3};
const BLZ_ARMOR_A = {1:1,2:2,3:3,4:4};
export function gearFromBlizzard(engine, equipment) {
  const gear = {}; const unknown = [];
  for (const e of equipment.equipped_items || []) {
    let slot = e.slot?.type; if (!slot) continue;
    // Some responses name paired slots FINGER / TRINKET without a number.
    if (slot === 'FINGER' || slot === 'TRINKET') slot = gear[slot + '_1'] ? slot + '_2' : slot + '_1';
    if (!SLOTS.includes(slot)) continue; // shirt, tabard
    const id = e.item?.id;
    const db = engine.items.get(id);
    const inv = BLZ_INV[e.inventory_type?.type];
    const q = BLZ_QUALITY[e.quality?.type];
    const sameName = db && (!e.name || e.name === db.n);
    let it;
    if (db && sameName) {
      it = {...db};
    } else {
      // Not in our database, or a random-suffix version whose stats differ from the base item: use Blizzard's stats.
      const s = {}; for (const st of e.stats || []) { const k = BLZ_STAT[st.type?.type]; if (k) s[k] = (s[k] || 0) + st.value; }
      if (e.armor?.value && !s.Armor) s.Armor = e.armor.value;
      it = {id, n: e.name || db?.n || ('Item ' + id), q: q ?? db?.q ?? 1, t: 0, il: e.level?.value || db?.il || 0, rl: e.requirements?.level?.value || 0, s, fromBlizzard: true};
      if (db) { it.ic = db.ic; it.u = db.u; it.a = db.a; it.baseName = db.n; }
      if (e.weapon?.dps?.value) it.dps = e.weapon.dps.value;
      if (e.unique_equipped) it.u = 1;
      unknown.push(it.n);
    }
    if (e.name) it.n = e.name;
    if (q != null) it.q = q;
    if (e.level?.value) it.il = e.level.value;
    // Slot type and weapon handedness: Blizzard's inventory type first, then our database, then the equipped slot.
    if (inv) { it.t = inv[0]; if (inv[1]) it.h = inv[1]; }
    else if (!it.t) it.t = db?.t || BLZ_SLOT_TYPE[slot] || (slot === 'MAIN_HAND' || slot === 'OFF_HAND' ? 13 : 0);
    if (it.t === 13) {
      if (!it.h && db?.h) it.h = db.h;
      if (!it.w) it.w = db?.w || (e.inventory_type?.type === 'SHIELD' ? 7 : e.inventory_type?.type === 'HOLDABLE' ? 5 : BLZ_WEAPON_W[e.item_subclass?.id]);
    } else if (!it.a && e.item_class?.id === 4 && BLZ_ARMOR_A[e.item_subclass?.id]) it.a = BLZ_ARMOR_A[e.item_subclass.id];
    it.blzSlot = slot;
    it.enchantments = (e.enchantments || []).map(x => x.display_string).filter(Boolean);
    gear[slot] = it;
  }
  return {gear, unknown};
}
