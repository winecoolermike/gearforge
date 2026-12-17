import { Engine, SLOTS, SLOT_LABEL, CLASSES, gearFromBlizzard } from './engine.js';
import { WORKER_URL } from './config.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct = x => (x >= 0 ? '+' : '') + (x * 100).toFixed(x !== 0 && Math.abs(x) < 0.001 ? 2 : 1) + '%';
const link = it => it.fromBlizzard ? '<span class="q' + (it.q || 1) + '">' + esc(it.n) + '</span>'
  : '<a class="q' + it.q + '" href="https://www.wowhead.com/forever/item=' + it.id + '" target="_blank" rel="noopener">' + esc(it.n) + '</a>';
const BADGE = {sim: ['sim', 'Simulated by WoWSims'], preset: ['preset', 'WoWSims preset weights'], fallback: ['fallback', 'Fallback weights, not simulated']};
const ROLE = {dps: 'damage', tank: 'tank', healer: 'healer', 'dps/tank': 'damage or tank'};

// ---------- SEO: page title and description follow the chosen spec ----------
// The plain home page keeps its static title from index.html (also what search
// engines see after rendering). The title follows the spec when the URL names a
// race, class or spec, or once the visitor changes class or spec.
let seoDynamic = (() => { const q = new URLSearchParams(location.search); return !!(q.get('spec') || q.get('class') || q.get('race')); })();
const setMeta = (sel, value) => { const el = document.head.querySelector(sel); if (el) el.setAttribute('content', value); };
function updateSeo() {
  if (!seoDynamic) return;
  const cls = CLASSES[state.classId]?.name, sp = engine.specByKey[state.specKey];
  if (!cls || !sp) return;
  let who = sp.name + ' ' + cls;
  if (sp.name === cls) who = cls;                       // e.g. a spec named after its class
  // Keep titles near 60 characters: drop the brand on long spec names (e.g. Beast Mastery Hunter).
  const title = who.length >= 20 ? who + ' BiS & Upgrades – WoW Forever' : who + ' BiS & Upgrades – WoW Forever | MyNextUpgrade';
  const desc = 'WoW Forever ' + who + ' BiS list and upgrade finder: next gear upgrades biggest first, every slot ranked BiS, Great, Good or Option by level.';
  document.title = title;
  setMeta('meta[name="description"]', desc);
  for (const k of ['og:title', 'twitter:title']) setMeta('meta[property="' + k + '"], meta[name="' + k + '"]', title);
  for (const k of ['og:description', 'twitter:description']) setMeta('meta[property="' + k + '"], meta[name="' + k + '"]', desc);
}

let engine, sample = null;
const state = {faction: 1, raceKey: 'dwarf', classId: 7, specKey: 'shaman/elemental', setIdx: 0, level: 21, gearMode: 'sample', live: null};

async function loadData() {
  const names = ['items', 'specs', 'races', 'sets', 'meta', 'mock-character'];
  const [items, specs, races, sets, meta, mock] = await Promise.all(names.map(n => fetch('data/' + n + '.json').then(r => { if (!r.ok) throw new Error(n + ' ' + r.status); return r.json(); })));
  engine = new Engine({items, specs, races, sets, meta}); sample = mock;
  $('dataVer').textContent = meta.commit.slice(0, 7) + ' (' + meta.commitDate.slice(0, 10) + ')';
}

// ---------- pickers ----------
function syncPickers() {
  document.querySelectorAll('.segbtn').forEach(b => b.classList.toggle('on', +b.dataset.faction === state.faction));
  const races = engine.racesFor(state.faction);
  if (!races.find(r => r.key === state.raceKey)) state.raceKey = races[0].key;
  $('race').innerHTML = races.map(r => '<option value="' + r.key + '"' + (r.key === state.raceKey ? ' selected' : '') + '>' + esc(r.name) + '</option>').join('');
  const race = engine.race(state.raceKey);
  const classes = engine.classList().filter(c => race.classes.includes(c.id));
  if (!classes.find(c => c.id === state.classId)) state.classId = classes[0].id;
  $('cls').innerHTML = classes.map(c => '<option value="' + c.id + '"' + (c.id === state.classId ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('');
  const specs = engine.specList(state.classId);
  if (!specs.find(s => s.key === state.specKey)) { state.specKey = specs[0].key; state.setIdx = 0; }
  $('spec').innerHTML = specs.map(s => '<option value="' + s.key + '"' + (s.key === state.specKey ? ' selected' : '') + '>' + esc(s.name) + (s.weightSets[0].source === 'fallback' ? ' (fallback weights)' : '') + '</option>').join('');
  const sets = engine.specByKey[state.specKey].weightSets;
  if (state.setIdx >= sets.length) state.setIdx = 0;
  $('preset').innerHTML = sets.map((w, i) => '<option value="' + i + '"' + (i === state.setIdx ? ' selected' : '') + '>' + esc(w.name) + '</option>').join('');
  $('preset').disabled = sets.length < 2;
  const canSample = state.classId === 7 && state.raceKey === 'dwarf' && !state.live; // the sample is a Dwarf shaman
  $('gearMode').querySelector('option[value=sample]').disabled = !canSample;
  if (!canSample && state.gearMode === 'sample') state.gearMode = 'empty';
  $('gearMode').value = state.gearMode;
  $('level').value = state.level;
}

function setStatus(msg, el = 'status', err) { $(el).textContent = msg; $(el).className = 'status' + (err ? ' err' : ''); }

function currentCharacter() {
  if (state.live) return state.live;
  const race = engine.race(state.raceKey);
  const cls = engine.classList().find(c => c.id === state.classId);
  if (state.gearMode === 'sample' && state.classId === 7) {
    return {profile: {...sample.profile, race: {id: race.blizzardId, name: race.name}, faction: {type: state.faction === 1 ? 'ALLIANCE' : 'HORDE', name: state.faction === 1 ? 'Alliance' : 'Horde'}}, equipment: sample.equipment, sample: true};
  }
  return {profile: {name: 'Fresh', surname: race.name + ' ' + cls.name, level: state.level, faction: {name: state.faction === 1 ? 'Alliance' : 'Horde'}, character_class: {id: cls.id, name: cls.name}, race: {name: race.name}}, equipment: {equipped_items: []}, sample: true, empty: true};
}

async function lookup(e) {
  e.preventDefault();
  if (!WORKER_URL) return setStatus('Live character lookup is coming soon. Until then, use "Pick a character" above to explore any class, race and spec.', 'lookupStatus');
  const first = $('first').value.trim(), sur = $('surname').value.trim(), region = $('region').value;
  if (!/^[\p{L}]{2,12}$/u.test(first) || !/^[\p{L}'-]{2,24}$/u.test(sur)) return setStatus('Type a first name and a surname.', 'lookupStatus', true);
  setStatus('Reading gear from Blizzard…', 'lookupStatus');
  try {
    const r = await fetch(WORKER_URL.replace(/\/$/, '') + '/api/character?region=' + region + '&slug=' + encodeURIComponent((first + '-' + sur).toLowerCase()));
    const j = await r.json(); if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
    state.live = {profile: j.profile, equipment: j.equipment, sample: false};
    state.classId = j.profile.character_class?.id || state.classId;
    state.faction = j.profile.faction?.type === 'HORDE' ? 2 : 1;
    const race = engine.races.find(x => x.blizzardId === j.profile.race?.id); if (race) state.raceKey = race.key;
    state.level = j.profile.level || 60;
    syncPickers(); render(); setStatus('Gear as of the last logout.', 'lookupStatus');
  } catch (err) { setStatus('Could not load that character: ' + err.message, 'lookupStatus', true); }
}

// ---------- render ----------
function render() {
  const ch = currentCharacter();
  const prof = engine.profile(state.specKey, state.setIdx, state.raceKey);
  const ctx = {classId: state.classId, level: state.level, faction: state.faction, noReqSlack: $('showNoReq').checked ? 10 : -999};
  const {gear, unknown} = gearFromBlizzard(engine, ch.equipment);
  const t0 = performance.now();
  const a = engine.analyze(gear, prof, ctx);
  const ms = Math.round(performance.now() - t0);
  $('results').hidden = false;
  const usePts = a.base.ep < 0.05 * a.planEp;
  const gainTxt = (g, p) => usePts ? '+' + g.toFixed(1) + ' pts' : pct(p);

  const p = ch.profile; const tot = a.base.totals.stats; const sp = prof.spec;
  let html = '<div class="who">' + esc(p.name) + ' ' + esc(p.surname || '') + '</div>';
  html += '<div class="chips"><span class="chip cy">Level ' + state.level + '</span><span class="chip">' + esc(p.race?.name || '') + '</span><span class="chip">' + esc(CLASSES[state.classId]?.name) + '</span><span class="chip gr">' + esc(sp.name) + ' · ' + ROLE[sp.role] + '</span><span class="chip">' + esc(p.faction?.name || '') + '</span>' + (ch.sample ? '<span class="chip go">' + (ch.empty ? 'NOTHING EQUIPPED' : 'SAMPLE DATA') + '</span>' : '') + '</div>';
  const [bc, bt] = BADGE[prof.source] || BADGE.fallback;
  html += '<div><span class="badge ' + bc + '">' + bt + '</span> <span class="hint">' + esc(prof.presetName) + '</span></div>';
  if (prof.source === 'fallback') {
    html += '<div class="banner">These weights were not simulated. WoWSims Forever has none for ' + esc(sp.name) + ' ' + esc(CLASSES[state.classId]?.name) + ' yet, so MyNextUpgrade built them from WoWSims numbers for similar specs plus Wowhead\'s stat guide. Treat the ranking as a rough guide.</div>';
    html += '<details class="more"><summary>How these fallback weights were made</summary><p class="hint">' + esc(prof.derivation) + '</p><p class="hint">' + prof.refs.map(u => '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(u.replace(/^https:\/\/(www\.)?/, '').slice(0, 60)) + '</a>').join('<br>') + '</p></details>';
  } else {
    html += '<div class="hint">Weights: <a href="https://github.com/wowsims/forever/blob/' + engine.specs.commit + '/' + esc(prof.file) + '#L' + prof.line + '" target="_blank" rel="noopener">' + esc(prof.file) + '</a>' + (prof.source === 'preset' ? ' (WoWSims preset; WoWSims does not say how it was measured)' : '') + '</div>';
  }
  html += '<div style="margin-top:8px">Gear score <b class="cy">' + a.base.ep.toFixed(1) + '</b> <span class="hint">· best set below scores ' + a.planEp.toFixed(1) + (usePts ? '' : ' (' + pct(a.planGainPct) + ')') + '</span></div>';
  for (const [st, label] of [['HitRating', 'Hit'], ['ExpertiseRating', 'Expertise']]) {
    const c = prof.caps[st]; if (!c) continue;
    const v = tot[st] || 0, capR = c.breaks[0];
    html += '<div style="margin-top:6px">' + label + ' ' + (v / 10).toFixed(1) + '% of ' + capR / 10 + '% cap' + (prof.base[st] ? ' <span class="hint">(includes ' + prof.base[st] / 10 + '% from your race)</span>' : '') + (c.soft ? ' <span class="hint">· soft cap: worth less after</span>' : '') + '</div><div class="meter"><i style="width:' + Math.min(100, v / capR * 100) + '%"></i></div>';
  }
  if (!prof.caps.HitRating && sp.role !== 'healer') html += '<div class="hint">No hit cap set for these weights.</div>';
  if (unknown.length) html += '<div class="banner">Not in the WoWSims item list, scored from Blizzard\'s stats: ' + esc(unknown.join(', ')) + '</div>';
  const rc = prof.race;
  if (rc) html += '<details class="more"><summary>' + esc(rc.name) + ' racials and what MyNextUpgrade does with them</summary><ul class="racials">' + rc.racials.map(x => '<li><span class="tag ' + x.scoring + '">' + ({modeled: 'Scored', shown: 'Shown', info: 'Info'}[x.scoring]) + '</span><b>' + esc(x.name) + '</b>: ' + esc(x.text) + (x.how ? ' <span class="hint">' + esc(x.how) + '</span>' : '') + '</li>').join('') + '</ul></details>';
  html += '<div class="hint">Analysed in ' + ms + ' ms.</div>';
  $('summary').innerHTML = html;

  $('picksHint').textContent = !a.picks.length ? 'Nothing better found for your level and filters.' : ch.empty
    ? 'Starting from nothing equipped: the best piece for each slot at your level, biggest gain first (in score points).'
    : 'Each gain is what that one piece adds if you swap it in today and change nothing else' + (usePts ? ' (in score points).' : ' (share of your current gear score).');
  $('picks').innerHTML = a.picks.map(k => '<li><div class="slotname">' + esc(SLOT_LABEL[k.slot]) + (k.replaced ? ' · replaces ' + esc(k.replaced.n) : ' · empty slot') + '</div><div class="pick-head">' + link(k.item) + '<span class="gain">' + gainTxt(k.gainToday, k.pct) + '</span></div><div class="why">' + esc(k.reason) + '</div></li>').join('');

  const groupLabel = {FINGER: 'Rings', TRINKET: 'Trinkets'};
  const openQ = new URLSearchParams(location.search).get('open');
  $('slots').innerHTML = a.rankings.map(rk => {
    const now = rk.slots.map(s => gear[s]?.n).filter(Boolean).join(' + ') || 'empty';
    const rows = rk.rows.slice(0, 15).map(r => '<tr class="' + (r.worn ? 'worn' : '') + '"><td><span class="tier ' + r.tier + '">' + r.tier + '</span></td><td>' + link(r.item) + (r.worn ? ' <span class="chip go">worn</span>' : '') + '<span class="src">' + esc(srcLine(r.item)) + '</span></td><td class="num ' + (r.gain > 1e-6 ? 'pos' : r.gain < -1e-6 ? 'neg' : 'zero') + '">' + (r.worn ? '—' : gainTxt(r.gain, r.pct)) + '</td></tr>').join('');
    return '<details' + (openQ === rk.group ? ' open' : '') + '><summary><span class="s-name">' + esc(groupLabel[rk.group] || SLOT_LABEL[rk.group]) + ' <span class="hint">(' + rk.rows.length + ')</span></span><span class="s-now">' + esc(now) + '</span></summary>' + (rows ? '<table>' + rows + '</table>' : '<p class="hint">No items for your class and level here.</p>') + '</details>';
  }).join('');

  $('worn').innerHTML = SLOTS.map(s => '<li><span class="slotname">' + SLOT_LABEL[s] + '</span><span>' + (gear[s] ? link(gear[s]) : '<span class="zero">empty</span>') + '</span></li>').join('');
  const counts = a.base.totals.setCount;
  $('setsBox').innerHTML = Object.keys(counts).length ? '<h3 style="margin:14px 0 6px;font-size:16px">Sets</h3>' + Object.entries(counts).map(([sid, n]) => {
    const s = engine.sets[sid];
    if (!s) return '<p class="hint">Set ' + sid + ': ' + n + ' pieces (bonus not in WoWSims auto-parsed list; not scored).</p>';
    return '<p><b>' + esc(s.name) + '</b> · ' + n + ' worn<br>' + s.bonuses.map(b => '<span class="' + (n >= b.pieces ? 'gr' : 'zero') + '">(' + b.pieces + ') ' + esc(b.text) + (b.valued ? '' : ' <i>(not scored)</i>') + '</span>').join('<br>') + '</p>';
  }).join('') : '';
  updateSeo();
  setStatus(ch.empty ? 'Showing a fresh ' + p.surname + ' at level ' + state.level + ' with nothing equipped.' : 'Showing the SAMPLE Dwarf shaman (made up, real items). Live character lookup is coming soon.');
  window.WH?.Tooltips?.refreshLinks?.();
}
function srcLine(it) {
  const bits = [it.rl > 1 ? 'Req. ' + it.rl : 'No level req.', 'ilvl ' + it.il];
  if (it.dps) bits.push(it.dps.toFixed(1) + ' dps');
  if (it.src?.length) bits.push(it.src[0].t);
  return bits.join(' · ');
}

// ---------- events ----------
const rerender = () => { syncPickers(); render(); };
document.querySelectorAll('.segbtn').forEach(b => b.addEventListener('click', () => { state.faction = +b.dataset.faction; state.live = null; rerender(); }));
$('race').addEventListener('change', e => { state.raceKey = e.target.value; state.live = null; rerender(); });
$('cls').addEventListener('change', e => { seoDynamic = true; state.classId = +e.target.value; state.live = null; state.setIdx = 0; if (state.classId !== 7) state.gearMode = 'empty'; rerender(); });
$('spec').addEventListener('change', e => { seoDynamic = true; state.specKey = e.target.value; state.setIdx = 0; rerender(); });
$('preset').addEventListener('change', e => { state.setIdx = +e.target.value; rerender(); });
$('gearMode').addEventListener('change', e => { state.gearMode = e.target.value; if (state.gearMode === 'sample') state.level = Math.max(state.level, 1); rerender(); });
$('level').addEventListener('change', e => { state.level = Math.max(1, Math.min(60, +e.target.value || 21)); rerender(); });
$('showNoReq').addEventListener('change', render);
$('lookupForm').addEventListener('submit', lookup);

try {
  await loadData();
  const q = new URLSearchParams(location.search);
  if (q.get('race')) { const r = engine.race(q.get('race')); if (r) { state.raceKey = r.key; state.faction = r.faction; } }
  if (q.get('class')) { const c = +q.get('class'); if (CLASSES[c]) { state.classId = c; if (c !== 7) state.gearMode = 'empty'; } }
  if (q.get('spec')) { const k = q.get('spec').includes('/') ? q.get('spec') : (engine.classList().find(c => c.id === state.classId).name.toLowerCase() + '/' + q.get('spec')); if (engine.specByKey[k]) { state.specKey = k; state.classId = engine.specByKey[k].classId; } }
  if (q.get('level')) state.level = Math.max(1, Math.min(60, +q.get('level') || 21));
  if (q.get('gear') === 'empty') state.gearMode = 'empty';
  rerender();
} catch (err) { setStatus('Could not load MyNextUpgrade data: ' + err.message, 'status', true); }
