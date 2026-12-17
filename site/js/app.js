import { Engine, SLOTS, SLOT_LABEL, CLASSES, STAT_LABEL, gearFromBlizzard } from './engine.js';
import { Planner, LEFT, RIGHT, WEAPON_ROW, SETUPS, SOURCES, setupsFor, setupOfGear, dualAt, sourceText, ARMOR_NAME } from './planner.js';
import { WORKER_URL } from './config.js';
import { stops, KIND_INFO, enchantPicks, enchantSource, enchantShort, priorityHtml } from './extras.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Our own icon when the item data has one; otherwise Wowhead's tooltip script adds a small icon to the link.
// Our own icon when the item data has one; otherwise Wowhead's tooltip script adds a small icon to the link.
const icon = it => it && it.ic ? '<img class="ic q' + (it.q ?? 1) + '" src="https://wow.zamimg.com/images/wow/icons/medium/' + esc(it.ic) + '.jpg" alt="" loading="lazy" width="36" height="36">' : it ? '<span class="ic none"></span>' : '<span class="ic empty"></span>';
const link = it => !it ? '<span class="muted">Empty</span>'
  : '<a class="iname q' + it.q + '" href="https://www.wowhead.com/forever/item=' + it.id + '" target="_blank" rel="noopener" data-wh-rename-link="false"' + (it.ic ? ' data-wh-icon-added="true"' : '') + '>' + esc(it.n) + '</a>';
const BADGE = {sim: ['sim', 'Simulated by WoWSims'], preset: ['preset', 'WoWSims preset weights'], fallback: ['fallback', 'Fallback weights, not simulated']};
const GAIN = {big: ['big', 'Big upgrade'], up: ['up', 'Upgrade'], small: ['small', 'Small upgrade'], set: ['set', 'Only with the set']};
const LS = 'mnu-owned-v1';

let engine, planner, sample, enchants = null;
const enchantsReady = fetch('data/enchants.json').then(r => r.ok ? r.json() : []).then(j => { enchants = j; if (lastA) renderEnchants(); }).catch(() => { enchants = []; });
const state = {
  mode: 'sample', live: null, region: 'us', faction: 1, raceKey: 'dwarf', classId: 7, specKey: 'shaman/elemental', setIdx: 0,
  level: 21, setup: 'two', sources: new Set(['dungeon', 'world', 'crafted']), armor: 'nocloth', hit: '', tab: 'now', specGuess: null, unknown: false,
};
let owned = {}; try { owned = JSON.parse(localStorage.getItem(LS) || '{}'); } catch { owned = {}; }
const charKey = () => state.mode === 'live' && state.live ? state.region + '/' + state.live.slug : state.mode;
const ownedFor = () => owned[charKey()] || {};

// ---------- SEO: the title follows the chosen spec once the URL or the visitor picks one ----------
let seoDynamic = (() => { const q = new URLSearchParams(location.search); return !!(q.get('spec') || q.get('class') || q.get('race') || q.get('c')); })();
const setMeta = (sel, value) => { const el = document.head.querySelector(sel); if (el) el.setAttribute('content', value); };
function updateSeo() {
  if (!seoDynamic) return;
  const cls = CLASSES[state.classId]?.name, sp = engine.specByKey[state.specKey];
  if (!cls || !sp) return;
  const who = sp.name === cls ? cls : sp.name + ' ' + cls;
  const title = who.length >= 20 ? who + ' BiS & Upgrades – WoW Forever' : who + ' BiS & Upgrades – WoW Forever | MyNextUpgrade';
  const desc = 'WoW Forever ' + who + ' BiS list and upgrade finder: next gear upgrades biggest first, every slot ranked BiS, Great, Good or Option by level.';
  document.title = title;
  setMeta('meta[name="description"]', desc);
  for (const k of ['og:title', 'twitter:title']) setMeta('meta[property="' + k + '"], meta[name="' + k + '"]', title);
  for (const k of ['og:description', 'twitter:description']) setMeta('meta[property="' + k + '"], meta[name="' + k + '"]', desc);
}

async function loadData() {
  const names = ['items', 'specs', 'races', 'sets', 'meta', 'mock-character'];
  const [items, specs, races, sets, meta, mock] = await Promise.all(names.map(n => fetch('data/' + n + '.json').then(r => { if (!r.ok) throw new Error(n + ' ' + r.status); return r.json(); })));
  engine = new Engine({items, specs, races, sets, meta}); planner = new Planner(engine); sample = mock;
  $('dataVer').textContent = meta.commit.slice(0, 7) + ' (' + meta.commitDate.slice(0, 10) + ')';
}

// ---------- character from the lookup ----------
const raceKeyFromBlizzard = r => { const byId = engine.races.find(x => x.blizzardId === r?.id); return (byId || engine.race(r?.name || ''))?.key; };
// Blizzard's profile (as passed on by our Worker) has no talents, so we read the spec from the gear: caster stats vs weapon stats.
function guessSpec(classId, gear) {
  let cast = 0, phys = 0, heal = 0, tank = 0;
  for (const it of Object.values(gear)) {
    if (!it?.s) continue; const s = it.s;
    cast += (s.SpellDamage || 0) * 1.5 + (s.Intellect || 0) + (s.Spirit || 0) * 0.5 + (s.MP5 || 0);
    heal += (s.HealingPower || 0) * 0.7;
    phys += (s.Strength || 0) + (s.Agility || 0) + (s.AttackPower || 0) * 0.5;
    tank += (s.DefenseRating || 0) * 2;
  }
  if (gear.OFF_HAND && gear.OFF_HAND.w === 7) tank += 10;
  const caster = cast + heal > phys, healer = heal > cast * 0.6;
  const mh = gear.MAIN_HAND;
  const pick = {
    1: tank > 20 ? 'protection' : (mh && mh.h !== 4 && gear.OFF_HAND?.t === 13 && gear.OFF_HAND.w !== 7) ? 'fury' : 'arms',
    2: caster ? 'holy' : tank > 20 ? 'protection' : 'retribution',
    3: 'beastmastery', 4: mh?.w === 2 ? 'assassination' : 'combat',
    5: caster && !healer ? 'shadow' : 'holy',
    7: caster ? (healer ? 'restoration' : 'elemental') : 'enhancement',
    8: 'fire', 9: 'affliction',
    11: caster ? (healer ? 'restoration' : 'balance') : 'feral',
  }[classId];
  const key = engine.specList(classId).find(s => s.key.endsWith('/' + pick))?.key || engine.specList(classId)[0].key;
  return key;
}

async function lookup(region, rawName) {
  const parts = rawName.trim().toLowerCase().split(/[\s-]+/).filter(Boolean);
  if (parts.length < 2) { status('Type the first name and surname, e.g. Maddog Mitch.', true); return; }
  const slug = parts[0] + '-' + parts.slice(1).join('');
  status('Looking up ' + rawName.trim() + '…');
  $('findBtn').disabled = true;
  try {
    const r = await fetch(WORKER_URL + '/api/character?region=' + region + '&slug=' + encodeURIComponent(slug));
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || ('Lookup failed (' + r.status + ')'));
    applyCharacter(j, {region, slug});
    status('');
    history.replaceState(null, '', '?c=' + region + '/' + slug);
  } catch (e) { status(e.message, true); }
  finally { $('findBtn').disabled = false; }
}
// Real spec from Blizzard's talents (tree with the most points). Null when talents are missing or nothing is spent.
function specFromTalents(classId, specs) {
  const primary = specs?.primary?.name; if (!primary) return null;
  return engine.specList(classId).find(s => s.name.toLowerCase() === primary.toLowerCase())?.key || null;
}
function talentText(specs) {
  if (!specs?.points?.length) return '';
  return specs.points.join('/');
}
function applyCharacter(j, {region, slug, isSample}) {
  const p = j.profile;
  const {gear, unknown} = gearFromBlizzard(engine, j.equipment);
  state.mode = isSample ? 'sample' : 'live';
  state.live = isSample ? null : {slug, profile: p, gear, unknown, fetched: j.fetched, specs: j.specializations || null};
  state.region = region || state.region;
  state.classId = p.character_class?.id || state.classId;
  state.level = Math.min(60, Math.max(1, p.level || state.level));
  state.faction = p.faction?.type === 'HORDE' ? 2 : 1;
  state.raceKey = raceKeyFromBlizzard(p.race) || engine.racesFor(state.faction, state.classId)[0].key;
  const talentSpec = isSample ? null : specFromTalents(state.classId, j.specializations);
  state.specKey = talentSpec || guessSpec(state.classId, gear); state.specGuess = state.specKey; state.specFromTalents = !!talentSpec; state.setIdx = 0;
  state.setup = setupOfGear(gear, state.classId, state.level);
  state.tab = 'now';
  if (isSample) state.sampleGear = gear;
  seoDynamic = seoDynamic || !isSample;
  render();
}
function status(msg, err) { const el = $('lookupStatus'); el.textContent = msg; el.classList.toggle('err', !!err); }

// ---------- current gear and scoring context ----------
function currentGear() {
  let g = {};
  if (state.mode === 'live' && state.live && state.live.profile.character_class?.id === state.classId) g = {...state.live.gear};
  else if (state.mode === 'sample' && state.sampleGear && state.classId === 7) g = {...state.sampleGear};
  for (const [slot, id] of Object.entries(ownedFor())) { const it = engine.items.get(+id); if (it) g[slot] = it; }
  return g;
}
function ctxFor(level) {
  const allowed = setupsFor(state.classId, level);
  return {classId: state.classId, level, faction: state.faction, sources: state.sources, armor: state.armor,
    setup: allowed.includes(state.setup) ? state.setup : (allowed[0] || 'two'), unknown: state.unknown, owned: new Set(Object.values(ownedFor()).map(Number))};
}
function profileNow() {
  const prof = engine.profile(state.specKey, state.setIdx, state.raceKey);
  const hitPct = parseFloat(state.hit);
  if (prof.stats.HitRating && hitPct >= 0 && hitPct <= 30) prof.caps = {...prof.caps, HitRating: {breaks: [hitPct * engine.HIT], post: [0], pct: hitPct, custom: true}};
  return prof;
}

// ---------- controls ----------
function seg(name, opts, cur, extra = '') {
  return '<div class="seg" role="group" aria-label="' + esc(name) + '">' + opts.map(([v, l, dis, title]) =>
    '<button type="button" class="segbtn' + (String(v) === String(cur) ? ' on' : '') + '" data-' + name + '="' + esc(v) + '"' + (dis ? ' disabled' : '') + (title ? ' title="' + esc(title) + '"' : '') + '>' + l + '</button>').join('') + '</div>' + extra;
}
function renderControls() {
  const races = engine.racesFor(state.faction);
  if (!races.find(r => r.key === state.raceKey)) state.raceKey = races[0].key;
  const race = engine.race(state.raceKey);
  const classes = engine.classList().filter(c => race.classes.includes(c.id));
  if (!classes.find(c => c.id === state.classId)) state.classId = classes[0].id;
  const specs = engine.specList(state.classId);
  if (!specs.find(s => s.key === state.specKey)) { state.specKey = specs[0].key; state.setIdx = 0; }
  const sp = engine.specByKey[state.specKey];
  const allowed = setupsFor(state.classId, state.level);
  if (!allowed.includes(state.setup)) state.setup = allowed[0] || 'two';
  const c = CLASSES[state.classId];
  const setupOpts = ['two', 'shield', 'held', 'dual'].filter(s => s === 'dual' ? c.dw : s === 'two' ? c.two.length : s === 'shield' ? c.shield : c.frill)
    .map(s => [s, SETUPS[s].label, !allowed.includes(s), s === 'dual' && !allowed.includes(s) ? 'Dual Wield is learned at level ' + dualAt(state.classId) : '']);
  const top = planner.maxArmor(state.classId, state.level);
  let h = '';
  h += '<div class="ctl-grid">';
  h += '<label>Class <select id="cls">' + classes.map(x => '<option value="' + x.id + '"' + (x.id === state.classId ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select></label>';
  h += '<label>Level <span class="stepper"><button type="button" class="step" data-step="-1" aria-label="Level down">−</button><input id="level" type="number" min="1" max="60" inputmode="numeric" value="' + state.level + '"><button type="button" class="step" data-step="1" aria-label="Level up">+</button></span></label>';
  h += '<label>Race <select id="race">' + races.map(r => '<option value="' + r.key + '"' + (r.key === state.raceKey ? ' selected' : '') + '>' + esc(r.name) + '</option>').join('') + '</select></label>';
  h += '<div class="lbl">Faction' + seg('faction', [[1, 'Alliance'], [2, 'Horde']], state.faction) + '</div>';
  h += '</div>';
  h += '<div class="lbl">Spec' + seg('spec', specs.map(s => [s.key, esc(s.name) + (s.weightSets[0].source === 'fallback' ? '<sup title="Fallback weights, not simulated">*</sup>' : '')]), state.specKey) + '</div>';
  if (sp.weightSets.length > 1) h += '<label class="ws">Weight set <select id="preset">' + sp.weightSets.map((w, i) => '<option value="' + i + '"' + (i === state.setIdx ? ' selected' : '') + '>' + esc(w.name) + '</option>').join('') + '</select></label>';
  h += '<div class="lbl">Your weapons' + seg('setup', setupOpts, state.setup) + '</div>';
  h += '<div class="lbl">Gear sources to include<div class="checks">' + SOURCES.map(([k, l]) => '<label class="chk"><input type="checkbox" data-src="' + k + '"' + (state.sources.has(k) ? ' checked' : '') + '> ' + l + '</label>').join('') + '<label class="chk" title="Items the data does not say where to get"><input type="checkbox" data-unknown="1"' + (state.unknown ? ' checked' : '') + '> Unknown source</label></div></div>';
  h += '<div class="lbl">Armor' + seg('armor', [['type', 'Only ' + ARMOR_NAME[top]], ['nocloth', 'No cloth', top === 1], ['any', 'Anything you can wear']], state.armor) + '</div>';
  h += '<div class="ctl-grid two"><label>Target hit % from gear <input id="hit" inputmode="decimal" placeholder="auto: your cap" value="' + esc(state.hit) + '"></label></div>';
  $('controls').innerHTML = h;
}

// ---------- results ----------
let lastA = null; const tabCache = new Map();
function render() {
  renderControls();
  updateSeo();
  const gear = currentGear(); const prof = profileNow(); const ctx = ctxFor(state.level);
  const a = planner.analyze(gear, prof, ctx); lastA = {a, gear, prof, ctx}; tabCache.clear();
  renderWho(gear, prof);
  renderHeadline(a, gear, prof, ctx);
  renderGlance();
  renderPicks(a, gear, prof);
  renderSlots(a);
  renderUnlocks(a, gear, prof, ctx);
  renderRoute(a);
  renderEnchants();
  $('results').hidden = false; $('jump').hidden = false;
  if (window.$WowheadPower?.refreshLinks) try { window.$WowheadPower.refreshLinks(); } catch {}
}
function renderWho(gear, prof) {
  const cls = CLASSES[state.classId].name, race = engine.race(state.raceKey).name, sp = engine.specByKey[state.specKey];
  let who, note = '';
  if (state.mode === 'live' && state.live) {
    const p = state.live.profile;
    who = '<b>' + esc(p.name + ' ' + (p.surname || '')) + '</b> · level ' + p.level + ' ' + esc(p.race?.name || race) + ' ' + esc(p.character_class?.name || cls) + ' · spec ' + esc(engine.specByKey[state.specGuess]?.name || sp.name) + (state.specFromTalents ? ' <span class="muted">(from your talents' + (talentText(state.live.specs) ? ' ' + esc(talentText(state.live.specs)) : '') + ')</span>' : state.specGuess === state.specKey ? ' <span class="muted">(read from your gear)</span>' : '');
    const ll = p.last_login_timestamp ? new Date(p.last_login_timestamp).toLocaleString([], {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}) : '';
    note = ll ? 'Snapshot from your last logout, ' + ll + '.' : 'Snapshot from your last logout' + (state.live.fetched ? ' (checked ' + new Date(state.live.fetched).toLocaleString([], {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}) + ')' : '') + '.';
    note += ' Log out in game, then search again, to update it.';
    if (p.equipped_item_level) note += ' Equipped item level ' + p.equipped_item_level + '.';
    if (state.live.specs?.tree_names?.length && state.live.specs.points.some(x => x > 0)) note += ' Talents: ' + state.live.specs.tree_names.map((n, i) => esc(n) + ' ' + state.live.specs.points[i]).join(' / ') + '.';
    if (p.character_class?.id !== state.classId) note += ' You switched class, so this plan starts from nothing equipped.';
    if (state.live.unknown.length) note += ' <details class="more"><summary>' + state.live.unknown.length + ' item(s) scored from Blizzard stats only</summary>Not in our item database (random-suffix or very new), so only the stats Blizzard sends are counted: ' + state.live.unknown.map(esc).join(', ') + '.</details>';
  } else if (state.mode === 'sample' && state.classId === 7) {
    who = '<b>Sample Stormcaller</b> · a made-up Dwarf Shaman with real items';
    note = 'This is sample gear. Type your own name above to load your character.';
  } else {
    who = '<b>Fresh ' + esc(race + ' ' + cls) + '</b> · level ' + state.level + ' · nothing equipped';
    note = 'Planning from empty slots. Type a name above to start from what a character wears.';
  }
  $('who').innerHTML = '<div class="who-line">' + who + '</div><div class="muted small">' + note + '</div>';
}
function renderHeadline(a, gear, prof, ctx) {
  const n = a.picks.length;
  const hitCap = prof.caps.HitRating; const HIT = engine.HIT;
  const gearHit = (a.base.totals.stats.HitRating || 0) - (prof.base.HitRating || 0);
  const sets = {}; for (const s of SLOTS) { const it = a.best.set[s]; if (it?.set) sets[it.set] = (sets[it.set] || 0) + 1; }
  const setChips = Object.entries(sets).filter(([, k]) => k >= 2).map(([id, k]) => '<span class="chip">' + k + '× ' + esc(engine.sets[id]?.name || 'set') + '</span>').join('');
  const srcNames = SOURCES.filter(([k]) => state.sources.has(k)).map(([, l]) => l.toLowerCase()).join(', ') || 'no sources';
  const b = BADGE[prof.source];
  let h = '<div class="eyebrow">Against the gear you have on</div>';
  h += '<div class="big-num">' + (n ? n + ' upgrade' + (n === 1 ? '' : 's') : 'You are set') + '</div>';
  h += '<p class="lead">' + (n ? n + ' slot' + (n === 1 ? '' : 's') + ' can be improved at level ' + state.level + ' using ' + esc(srcNames) + '. Start at the top of the list, or follow the stops below to grab several in one trip.' : 'Every slot already holds the best piece from ' + esc(srcNames) + '. <button type="button" class="linkbtn" data-step="5">Look 5 levels ahead</button> or tick more gear sources.') + '</p>';
  h += '<div class="chips"><span class="chip gr">' + a.done + ' of ' + a.slotCount + ' slots done</span>';
  if (hitCap) h += '<span class="chip cy">Hit from gear ' + (gearHit / HIT).toFixed(1) + '% · cap ' + (hitCap.breaks[0] / HIT).toFixed(1) + '%' + (prof.base.HitRating ? ' (+' + (prof.base.HitRating / HIT) + '% racial)' : '') + '</span>';
  h += setChips + '<span class="chip badge ' + b[0] + '">' + b[1] + '</span></div>';
  // Weapon setups compared as packages
  if (a.setups.length > 1) {
    const topEp = a.setups[0].ep;
    h += '<div class="setups"><div class="lbl">Best weapon combo for each style</div>' + a.setups.map(s =>
      '<button type="button" class="setup' + (s.setup === ctx.setup ? ' on' : '') + '" data-setup="' + s.setup + '"><b>' + SETUPS[s.setup].label + '</b><span>' + (s.ep >= topEp - 1e-9 ? '<em class="gr">best</em>' : '−' + ((topEp - s.ep) / Math.max(topEp, 1e-6) * 100).toFixed(1) + '%') + '</span><small>' + esc([s.mh?.n, s.oh?.n].filter(Boolean).join(' + ') || 'nothing found') + '</small></button>').join('') + '</div>';
  }
  const notes = [];
  if (state.level < 60) notes.push('<b>Level ' + state.level + '.</b> Only gear you can use at this level is listed. Stat values are WoWSims\' level-60 numbers, so gains are shown in words, not exact damage.');
  if (CLASSES[state.classId].armor40 && state.level < 40) notes.push(CLASSES[state.classId].name + 's learn ' + ARMOR_NAME[CLASSES[state.classId].armor40] + ' at level 40; until then ' + ARMOR_NAME[planner.maxArmor(state.classId, state.level)] + ' and lighter is offered.');
  if (hitCap) notes.push('Hit counts only up to ' + (hitCap.breaks[0] / HIT).toFixed(1) + '%' + (hitCap.custom ? ' (your setting)' : ' (raid boss cap for your spec)') + '. Monsters near your level are easier to hit, so while leveling hit matters a bit less than shown.');
  if (prof.source === 'fallback') notes.push('<b class="go">Fallback weights, not simulated.</b> WoWSims has no weights for this spec yet, so these are built from similar specs and Wowhead\'s stat order. Treat the order as a rough guide.');
  notes.push('Enchants are not counted, and neither are talent effects. Random-suffix items you wear are scored from the stats Blizzard sends. Each piece is valued with the rest of your best set around it.');
  h += '<ul class="notes">' + notes.map(x => '<li>' + x + '</li>').join('') + '</ul>';
  const race = engine.race(state.raceKey);
  h += '<details class="more"><summary>Weights, caps and ' + esc(race.name) + ' racials</summary>';
  h += '<p class="small">Weights: <b>' + esc(prof.presetName) + '</b>' + (prof.file ? ' from WoWSims <code>' + esc(prof.file) + '</code>' : '') + '.' + (prof.derivation ? ' ' + esc(prof.derivation) : '') + '</p>';
  h += '<ul class="racials">' + race.racials.map(r => '<li><span class="tag ' + r.scoring + '">' + (r.scoring === 'modeled' ? 'counted' : r.scoring === 'shown' ? 'shown' : 'info') + '</span><b>' + esc(r.name) + '</b> ' + esc(r.text) + (r.how ? ' <span class="muted">' + esc(r.how) + '</span>' : '') + '</li>').join('') + '</ul></details>';
  h += '<details class="more"><summary>What ' + esc(prof.spec?.name || 'this spec') + ' values most</summary><p class="small muted">Value of one point of each stat for your spec, from ' + (prof.source === 'fallback' ? 'our fallback weights' : 'WoWSims Forever') + '. Capped stats only count until the cap. While leveling, the order is what matters: these are level-60 values.</p>' + priorityHtml(prof) + '</details>';
  h += '<div class="sharebar"><button type="button" class="ghost" id="share">Share this plan</button><a class="small" href="bis/' + state.specKey.split('/')[1] + '-' + CLASSES[state.classId].name.toLowerCase() + '/">Level 60 ' + esc((prof.spec?.name || '') + ' ' + CLASSES[state.classId].name) + ' BiS list →</a><span class="muted small">Ranked in ' + a.ms + ' ms</span></div>';
  $('headline').innerHTML = h;
}
function setAt(level) {
  if (level === state.level || !lastA) return lastA.a.best.set;
  if (tabCache.has(level)) return tabCache.get(level);
  const {gear, prof} = lastA;
  const set = planner.bestSet(gear, prof, ctxFor(level)).set; tabCache.set(level, set); return set;
}
function cell(slot, it, worn, side) {
  const gearAll = lastA.gear;
  const pair = {FINGER_1: 'FINGER_2', FINGER_2: 'FINGER_1', TRINKET_1: 'TRINKET_2', TRINKET_2: 'TRINKET_1'}[slot];
  const have = !!it && ((worn && it.id === worn.id) || (pair && gearAll[pair] && gearAll[pair].id === it.id));
  const lbl = SLOT_LABEL[slot] + (have ? ' · you have it' : '');
  let sub = '';
  if (!it && slot === 'OFF_HAND' && lastA.ctx.setup === 'two') return '<div class="cell held ' + side + '"><span class="ic empty"></span><div><div class="slbl">Off hand</div><div class="muted small">Two-hander uses both hands</div></div></div>';
  if (it) sub = '<div class="src">' + esc(sourceText(it, state.faction)) + (it.il ? ' · item level ' + it.il : '') + (it.rl > 1 ? ' · requires ' + it.rl : '') + '</div>' + statLine(it);
  return '<div class="cell ' + side + (have ? ' have' : it ? ' new' : '') + '">' + icon(it) + '<div class="ctext"><div class="slbl">' + lbl + '</div>' + link(it) + sub + '</div></div>';
}
// Stats line for items scored from Blizzard's data (random-suffix or not in our database).
function statLine(it) {
  if (!it?.fromBlizzard) return '';
  const parts = Object.entries(it.s || {}).filter(([k, v]) => v && k !== 'Armor').map(([k, v]) => '+' + v + ' ' + (STAT_LABEL[k] || k));
  if (it.s?.Armor) parts.unshift(it.s.Armor + ' armor');
  if (it.dps) parts.unshift(it.dps.toFixed(1) + ' damage per second');
  return parts.length ? '<div class="src stats">' + esc(parts.join(', ')) + '</div>' : '';
}
function renderGlance() {
  // On "What you wear", the weapons row shows what is worn, whatever setup is selected.

  const gear = lastA.gear;
  const lv = state.level, tabs = [['now', 'Level ' + lv + ' best']];
  if (lv < 60) tabs.push(['p5', 'At level ' + Math.min(60, lv + 5)]);
  if (lv < 55) tabs.push(['p10', 'At level ' + Math.min(60, lv + 10)]);
  tabs.push(['wear', 'Equipped now']);
  if (!tabs.find(t => t[0] === state.tab)) state.tab = 'now';
  const set = state.tab === 'wear' ? gear : setAt(state.tab === 'p5' ? Math.min(60, lv + 5) : state.tab === 'p10' ? Math.min(60, lv + 10) : lv);
  let h = '<div class="tabs" role="tablist">' + tabs.map(([k, l]) => '<button type="button" role="tab" class="tab' + (k === state.tab ? ' on' : '') + '" data-tab="' + k + '" aria-selected="' + (k === state.tab) + '">' + l + '</button>').join('') + '</div>';
  h += '<div class="doll"><div class="col">' + LEFT.map(s => cell(s, set[s], gear[s], 'l')).join('') + '</div><div class="col">' + RIGHT.map(s => cell(s, set[s], gear[s], 'r')).join('') + '</div></div>';
  h += '<div class="wrow">' + WEAPON_ROW.map(s => cell(s, set[s], gear[s], 'w')).join('') + '</div>';
  h += '<div class="legend"><span class="sw have"></span> already equipped <span class="sw new"></span> an upgrade</div>';
  $('glance').innerHTML = h;
  if (window.$WowheadPower?.refreshLinks) try { window.$WowheadPower.refreshLinks(); } catch {}
}
function renderPicks(a, gear, prof) {
  const own = ownedFor();
  const ownedRows = Object.entries(own).map(([slot, id]) => { const it = engine.items.get(+id); return it ? '<span class="chip gr">' + esc(SLOT_LABEL[slot]) + ': ' + esc(it.n) + ' <button type="button" class="x" data-unown="' + slot + '" aria-label="Undo">×</button></span>' : ''; }).join('');
  let h = ownedRows ? '<div class="chips owned"><span class="muted small">You own:</span>' + ownedRows + '</div>' : '';
  if (!a.picks.length) h += '<li class="empty"><b>Nothing to chase right now.</b> Your gear is the best the ticked sources offer at level ' + state.level + '. Try <button type="button" class="linkbtn" data-step="5">five levels ahead</button> or tick Raids, Reputation or PvP in the settings.</li>';
  h += a.picks.map((p, i) => {
    const g = GAIN[p.label];
    const pctTxt = state.level >= 60 && p.gain > 0 && a.base.ep > 0 ? '<div class="pct">+' + (p.gain / a.base.ep * 100).toFixed(1) + '%</div>' : '';
    const gets = (p.weapons ? p.items.filter(x => x.item) : [p]).map(x => '<div class="get">' + icon(x.item) + '<div>' + link(x.item) + (p.weapons ? ' <span class="muted small">' + SLOT_LABEL[x.slot] + '</span>' : '') + (x.item.set ? ' <span class="tag set">SET</span>' : '') + '<div class="src">' + esc(sourceText(x.item, state.faction)) + (x.item.rl > 1 ? ' · level ' + x.item.rl : '') + '</div></div></div>').join('');
    const repl = (p.weapons ? p.items : [p]).map(x => x.replaced ? link(x.replaced) : '<span class="muted">an empty slot</span>').join(' + ');
    const why = p.label === 'set' ? '<p class="small setnote">Alone it adds nothing yet; it earns its place by completing a set bonus with your other best pieces.</p>' : '';
    const alts = p.alts.length ? '<div class="alts"><div class="k">Backups</div>' + p.alts.map((x, j) => '<div class="alt"><span class="rank">' + (j + 2) + (j ? 'rd' : 'nd') + '</span>' + icon(x.item) + '<div>' + link(x.item) + ' <span class="muted small">' + (x.behind <= 0.01 ? 'almost the same' : x.behind <= 0.03 ? 'close behind' : 'fallback') + '</span><div class="src">' + esc(sourceText(x.item, state.faction)) + '</div></div></div>').join('') + '</div>' : '';
    const ownBtn = p.weapons ? p.items.filter(x => x.item).map(x => '<button type="button" class="own" data-own="' + x.slot + ':' + x.item.id + '">✓ I own ' + (p.items.filter(y => y.item).length > 1 ? esc(x.item.n) : 'this') + '</button>').join('') : '<button type="button" class="own" data-own="' + p.slot + ':' + p.item.id + '">✓ I own this</button>';
    return '<li class="pick g-' + g[0] + '"><div class="pslot"><span class="num">' + (i + 1) + '</span>' + (p.weapons ? 'Weapons' : SLOT_LABEL[p.slot]) + '</div>'
      + '<div class="pmain"><div class="k">Upgrade</div>' + gets + '<div class="k">Replaces</div><div class="repl">' + repl + '</div>' + ownBtn + '</div>'
      + '<div class="pwhy"><div class="k">What changes</div>' + why + '<ul>' + p.why.map(w => '<li class="' + (w.good ? 'pos' : 'neg') + '">' + esc(w.text) + '</li>').join('') + '</ul>' + alts + '</div>'
      + '<div class="pgain"><div class="glbl ' + g[0] + '">' + g[1] + '</div>' + pctTxt + '<div class="muted tiny">swapped in alone</div></div></li>';
  }).join('');
  $('picks').innerHTML = h;
}
function renderSlots(a) {
  $('slots').innerHTML = a.rankings.map((rk, i) => {
    const best = rk.rows[0];
    const wear = rk.worn.length ? ' · you wear ' + rk.worn.map(x => esc(x.n)).join(', ') : '';
    return '<details class="slot" data-i="' + i + '"><summary><span class="sname">' + esc(rk.label) + '</span><span class="smeta">' + rk.rows.length + ' piece' + (rk.rows.length === 1 ? '' : 's') + (best ? ' · best: ' + esc(best.item.n) : '') + wear + '</span></summary><div class="tbl"></div></details>';
  }).join('');
}
function slotTable(rk, all) {
  const rows = all ? rk.rows : rk.rows.slice(0, 25);
  let h = '<table><thead><tr><th>Item</th><th>Tier</th><th class="r">vs what you wear</th></tr></thead><tbody>';
  h += rows.map(r => '<tr class="' + (r.worn ? 'worn' : '') + '"><td><div class="get">' + icon(r.item) + '<div>' + link(r.item) + (r.worn ? ' <span class="tag have">WORN</span>' : '') + '<div class="src">' + esc(sourceText(r.item, state.faction)) + (r.item.rl > 1 ? ' · level ' + r.item.rl : '') + '</div></div></div></td><td><span class="tier t-' + r.tier.toLowerCase() + '">' + r.tier + '</span></td><td class="r ' + (r.gain > 1e-9 ? 'gr' : 'muted') + '">' + (r.worn ? '—' : r.gain > 1e-9 ? 'better' + (lastA.a.base.ep > 0 ? ' +' + (r.gain / lastA.a.base.ep * 100).toFixed(1) + '%' : '') : 'not better') + '</td></tr>').join('');
  h += '</tbody></table>';
  if (!all && rk.rows.length > 25) h += '<button type="button" class="linkbtn more-rows">Show all ' + rk.rows.length + '</button>';
  return h;
}
function renderUnlocks(a, gear, prof, ctx) {
  const lv = state.level;
  if (lv >= 60) { $('unlocksCard').hidden = true; return; }
  const next = setAt(Math.min(60, lv + 5));
  const seen = new Set(); const rows = [];
  for (const s of SLOTS) { const it = next[s]; if (!it || it.rl <= lv || seen.has(it.id)) continue; seen.add(it.id); rows.push({slot: s, item: it}); }
  rows.sort((x, y) => x.item.rl - y.item.rl);
  $('unlocksCard').hidden = false;
  $('unlocks').innerHTML = rows.length ? rows.map(r => '<div class="cell u">' + icon(r.item) + '<div class="ctext">' + link(r.item) + '<div class="src">At level ' + r.item.rl + ' · ' + SLOT_LABEL[r.slot] + ' · ' + esc(sourceText(r.item, state.faction)) + '</div></div></div>').join('') : '<p class="muted">Nothing new in your best set over the next 5 levels from the sources you ticked.</p>';
}

// ---------- events ----------
let t = null; const rerender = (ms = 0) => { clearTimeout(t); t = setTimeout(render, ms); };
function bind() {
  $('lookupForm').addEventListener('submit', e => { e.preventDefault(); lookup(state.region, $('charName').value); });
  document.querySelectorAll('[data-region]').forEach(b => b.addEventListener('click', () => { state.region = b.dataset.region; document.querySelectorAll('[data-region]').forEach(x => x.classList.toggle('on', x === b)); }));
  $('trySample').addEventListener('click', () => { applyCharacter(sample, {region: 'us', isSample: true}); history.replaceState(null, '', location.pathname); });
  $('tryFresh').addEventListener('click', () => { state.mode = 'fresh'; state.live = null; render(); document.getElementById('controls').scrollIntoView({behavior: 'smooth', block: 'start'}); });
  $('controls').addEventListener('change', e => {
    const el = e.target;
    if (el.id === 'cls') { state.classId = +el.value; state.setIdx = 0; seoDynamic = true; }
    else if (el.id === 'race') { state.raceKey = el.value; }
    else if (el.id === 'preset') { state.setIdx = +el.value; }
    else if (el.id === 'level') { state.level = Math.max(1, Math.min(60, Math.round(+el.value || 1))); }
    else if (el.id === 'hit') { state.hit = el.value.trim(); }
    else if (el.dataset.src) { el.checked ? state.sources.add(el.dataset.src) : state.sources.delete(el.dataset.src); }
    else if (el.dataset.unknown) { state.unknown = el.checked; }
    else return;
    rerender();
  });
  $('controls').addEventListener('input', e => { if (e.target.id === 'level' && e.target.value) { state.level = Math.max(1, Math.min(60, Math.round(+e.target.value || 1))); rerender(450); } });
  document.body.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.step) { state.level = Math.max(1, Math.min(60, state.level + +b.dataset.step)); rerender(); }
    else if (b.dataset.faction) { state.faction = +b.dataset.faction; rerender(); }
    else if (b.dataset.spec) { state.specKey = b.dataset.spec; state.setIdx = 0; seoDynamic = true; rerender(); }
    else if (b.dataset.setup) { state.setup = b.dataset.setup; rerender(); }
    else if (b.dataset.armor) { state.armor = b.dataset.armor; rerender(); }
    else if (b.dataset.tab) { state.tab = b.dataset.tab; renderGlance(); }
    else if (b.dataset.own) { const [slot, id] = b.dataset.own.split(':'); const k = charKey(); owned[k] = {...(owned[k] || {}), [slot]: +id}; localStorage.setItem(LS, JSON.stringify(owned)); rerender(); }
    else if (b.dataset.unown) { const k = charKey(); if (owned[k]) delete owned[k][b.dataset.unown]; localStorage.setItem(LS, JSON.stringify(owned)); rerender(); }
    else if (b.id === 'share') { sharePlan(b); }
    else if (b.dataset.jumpTop) { window.scrollTo({top: 0, behavior: 'smooth'}); }
    else if (b.classList.contains('more-rows')) { const d = b.closest('details'); d.querySelector('.tbl').innerHTML = slotTable(lastA.a.rankings[+d.dataset.i], true); }
  });
  $('slots').addEventListener('toggle', e => { const d = e.target; if (d.open && !d.dataset.done) { d.querySelector('.tbl').innerHTML = slotTable(lastA.a.rankings[+d.dataset.i]); d.dataset.done = 1; if (window.$WowheadPower?.refreshLinks) try { window.$WowheadPower.refreshLinks(); } catch {} } }, true);
}
async function sharePlan(b) {
  const url = shareUrl(); const sp = engine.specByKey[state.specKey];
  const title = (state.mode === 'live' && state.live ? state.live.profile.name + ': ' : '') + sp.name + ' ' + CLASSES[state.classId].name + ' upgrades at level ' + state.level;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({title, url}); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); b.textContent = 'Link copied ✓'; setTimeout(() => { b.textContent = 'Share this plan'; }, 2500); }
  catch { prompt('Copy this link', url); }
}
// ---------- where to go next ----------
const GAIN_ORDER = ['big', 'up', 'small', 'set'];
function renderRoute(a) {
  const {ranked, loose} = stops(a.picks, state.faction, state.sources, a.base.ep);
  const card = $('routeCard');
  if (!ranked.length && !loose.length) { card.hidden = true; return; }
  card.hidden = false;
  const row = r => '<li class="srow">' + icon(r.item) + '<div class="ctext">' + link(r.item) + ' <span class="muted small">' + esc(SLOT_LABEL[r.slot]) + '</span><div class="src">' + esc(r.what[0].toUpperCase() + r.what.slice(1)) + (r.item.rl > 1 ? ' · level ' + r.item.rl : '') + '</div></div><span class="glbl ' + r.label + '">' + GAIN[r.label][1] + '</span></li>';
  let h = ranked.map((st, i) => {
    const best = GAIN_ORDER.find(g => st.rows.some(r => r.label === g));
    const kinds = st.kinds.filter(k => k !== 'random').map(k => '<span class="tag k-' + k + '">' + KIND_INFO[k].label + '</span>').join('');
    return '<li class="stop' + (i < 3 ? ' hot' : '') + '"><div class="stop-h"><span class="num">' + (i + 1) + '</span><div><div class="stop-place">' + esc(st.place) + '</div><div class="stop-meta">' + kinds + '<span class="muted small">' + st.rows.length + ' upgrade' + (st.rows.length === 1 ? '' : 's') + (st.big ? ' · ' + st.big + ' big' : '') + (st.sure ? ' · guaranteed' : ' · random drop') + '</span></div></div>' + (i < 3 ? '<span class="first">Do first</span>' : '') + '</div><ul class="srows">' + st.rows.map(row).join('') + '</ul></li>';
  }).join('');
  const lr = loose.flatMap(st => st.rows);
  if (lr.length) h += '<li class="stop loose"><details><summary><b>No fixed spot</b> <span class="muted small">' + lr.length + ' piece' + (lr.length === 1 ? '' : 's') + ' with no listed source, usually world drops or the auction house</span></summary><ul class="srows">' + lr.map(row).join('') + '</ul></details></li>';
  $('stops').innerHTML = h;
}
// ---------- enchants ----------
function renderEnchants() {
  const card = $('enchCard'); if (!lastA) return;
  if (!enchants) { card.hidden = false; $('ench').innerHTML = '<p class="muted small">Loading enchants…</p>'; return; }
  const {a, prof, ctx} = lastA;
  const rows = enchantPicks(engine, enchants, a.best.set, prof, {classId: state.classId, setup: ctx.setup, level: state.level});
  if (!rows.length) { card.hidden = true; return; }
  card.hidden = false;
  const enLink = en => '<a class="iname q' + (en.q || 1) + '" href="https://www.wowhead.com/forever/' + (en.item && !/^Enchant /.test(en.n) ? 'item=' + en.item : 'spell=' + en.sp) + '" target="_blank" rel="noopener" data-wh-rename-link="false" data-wh-icon-added="true">' + esc(enchantShort(en)) + '</a>';
  const enIcon = en => en.ic ? '<img class="ic q' + (en.q || 1) + '" src="https://wow.zamimg.com/images/wow/icons/medium/' + esc(en.ic) + '.jpg" alt="" loading="lazy" width="36" height="36">' : '<span class="ic none"></span>';
  let h = '<p class="hint">' + (state.level < 60 ? 'Only enchants with a formula at or below level ' + state.level + ' are shown (formula levels from WoWSims). ' : '') + 'Each is tried on your best piece for that slot, so hit caps still apply. ' + (state.level >= 60 ? 'Percentages are the score gain on the whole set.' : 'While leveling, read the order, not the size.') + '</p>';
  h += '<div class="egrid">' + rows.map(r => {
    const [b, alt] = r.rows;
    return '<div class="ench"><div class="slbl">' + esc(SLOT_LABEL[r.slot]) + '</div><div class="get">' + enIcon(b.en) + '<div>' + enLink(b.en) + (state.level >= 60 ? ' <span class="gr small">+' + (b.gain / Math.max(r.base, 1e-6) * 100).toFixed(1) + '%</span>' : '') + '<div class="src">' + esc(enchantSource(b.en, state.faction)) + '</div></div></div>' + (alt ? '<div class="ealt muted small">or ' + enLink(alt.en) + ' · ' + esc(enchantSource(alt.en, state.faction)) + '</div>' : '') + '</div>';
  }).join('') + '</div>';
  $('ench').innerHTML = h;
  if (window.$WowheadPower?.refreshLinks) try { window.$WowheadPower.refreshLinks(); } catch {}
}
// Highlight the section in view in the jump bar.
function watchJump() {
  if (!('IntersectionObserver' in window)) return;
  const links = [...document.querySelectorAll('#jump a[href^="#"]')];
  const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) links.forEach(l => l.classList.toggle('on', l.getAttribute('href') === '#' + e.target.id)); }, {rootMargin: '-45% 0px -50% 0px'});
  links.forEach(l => { const t = document.querySelector(l.getAttribute('href')); if (t) io.observe(t); });
}
function shareUrl() {
  const q = new URLSearchParams();
  if (state.mode === 'live' && state.live) q.set('c', state.region + '/' + state.live.slug);
  else { q.set('race', state.raceKey); q.set('class', state.classId); if (state.mode === 'fresh') q.set('gear', 'empty'); }
  q.set('spec', state.specKey.split('/')[1]); q.set('level', state.level); q.set('weapons', state.setup);
  return location.origin + location.pathname + '?' + q.toString();
}

(async function main() {
  try { await loadData(); } catch (e) { status('Could not load data: ' + e.message, true); return; }
  bind(); watchJump();
  const q = new URLSearchParams(location.search);
  const c = q.get('c');
  // Sample first (instant), then apply URL choices.
  applyCharacter(sample, {region: 'us', isSample: true});
  if (q.get('race')) { const r = engine.race(q.get('race')); if (r) { state.raceKey = r.key; state.faction = r.faction; } }
  if (q.get('class') && CLASSES[+q.get('class')]) { state.classId = +q.get('class'); if (state.classId !== 7) state.mode = 'fresh'; }
  if (q.get('gear') === 'empty') state.mode = 'fresh';
  const applyRest = () => {
    if (q.get('spec')) { const s = q.get('spec'); const k = engine.specByKey[s] ? s : CLASSES[state.classId] && engine.specList(state.classId).find(x => x.key.endsWith('/' + s))?.key; if (k && engine.specByKey[k].classId === state.classId) state.specKey = k; }
    if (q.get('level')) state.level = Math.max(1, Math.min(60, +q.get('level') || state.level));
    if (q.get('weapons') && SETUPS[q.get('weapons')]) state.setup = q.get('weapons');
  };
  applyRest(); render();
  if (c && /^(us|eu)\/[^/]+$/.test(c)) {
    const [region, slug] = c.split('/');
    state.region = region; document.querySelectorAll('[data-region]').forEach(x => x.classList.toggle('on', x.dataset.region === region));
    $('charName').value = slug.replace('-', ' ');
    await lookup(region, slug.replace('-', ' '));
    if (state.mode === 'live') { applyRest(); render(); }
  }
})();
