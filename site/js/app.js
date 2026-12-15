import { Engine, SLOTS, SLOT_LABEL, CLASSES, CLASS_KEY, HIT_CAP_PCT, STAT_LABEL, gearFromBlizzard } from './engine.js';
import { WORKER_URL } from './config.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct = x => (x >= 0 ? '+' : '') + (x * 100).toFixed(x !== 0 && Math.abs(x) < 0.001 ? 2 : 1) + '%';
const link = it => it.fromBlizzard ? '<span class="q' + (it.q || 1) + '">' + esc(it.n) + '</span>'
  : '<a class="q' + it.q + '" href="https://www.wowhead.com/forever/item=' + it.id + '" target="_blank" rel="noopener">' + esc(it.n) + '</a>';

let engine, char = null;
const state = {classId: 7, specKey: 'shaman/elemental', preset: 0, level: 21, faction: 1};

async function loadData() {
  const [items, weights, sets, meta] = await Promise.all(['items', 'weights', 'sets', 'meta'].map(n => fetch('data/' + n + '.json').then(r => r.json())));
  engine = new Engine({items, weights, sets, meta});
  $('dataVer').textContent = meta.commit.slice(0, 7) + ' (' + meta.commitDate.slice(0, 10) + ')';
}

function fillSpecs() {
  const specs = engine.specList(state.classId);
  if (!specs.find(s => s.key === state.specKey)) state.specKey = specs[0]?.key;
  $('spec').innerHTML = specs.map(s => '<option value="' + s.key + '"' + (s.key === state.specKey ? ' selected' : '') + '>' + esc(cap(s.spec)) + (s.presets.length ? '' : ' (no sim weights yet)') + '</option>').join('');
  fillPresets();
}
function fillPresets() {
  const w = engine.weights[state.specKey];
  const ps = w?.presets || [];
  $('preset').innerHTML = ps.length ? ps.map((p, i) => '<option value="' + i + '">' + esc(p.name) + '</option>').join('') : '<option value="0">Placeholder</option>';
  state.preset = 0; $('preset').disabled = ps.length < 2;
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

function setStatus(msg, err) { $('status').textContent = msg; $('status').className = 'status' + (err ? ' err' : ''); }

async function loadSample() {
  const m = await fetch('data/mock-character.json').then(r => r.json());
  char = {profile: m.profile, equipment: m.equipment, sample: true};
  state.classId = m.profile.character_class.id; state.faction = 1;
  state.level = +$('level').value || m.profile.level;
  fillSpecs(); render();
  setStatus('Showing the SAMPLE character (made up, real items). Live character lookup is coming soon.');
}

async function lookup(e) {
  e.preventDefault();
  const first = $('first').value.trim(), sur = $('surname').value.trim(), region = $('region').value;
  if (!WORKER_URL) { setStatus('Live character lookup is coming soon. Showing the sample shaman so you can explore the upgrade list and slot rankings.'); if (!char || !char.sample) return loadSample(); return; }
  if (!/^[\p{L}]{2,12}$/u.test(first) || !/^[\p{L}'-]{2,24}$/u.test(sur)) return setStatus('Type a first name and a surname.', true);
  setStatus('Reading gear from Blizzard…');
  try {
    const slug = (first + '-' + sur).toLowerCase();
    const r = await fetch(WORKER_URL.replace(/\/$/, '') + '/api/character?region=' + region + '&slug=' + encodeURIComponent(slug));
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
    char = {profile: j.profile, equipment: j.equipment, sample: false};
    state.classId = j.profile.character_class?.id || 7;
    state.faction = j.profile.faction?.type === 'HORDE' ? 2 : 1;
    state.level = +$('level').value || j.profile.level || 60;
    fillSpecs(); render(); setStatus('Gear as of the last logout.');
  } catch (err) { setStatus('Could not load that character: ' + err.message + '. Characters show up from level 10, after logging out.', true); }
}

function render() {
  if (!char) return;
  const prof = engine.profile(state.specKey, state.preset);
  const ctx = {classId: state.classId, level: state.level, faction: state.faction, noReqSlack: $('showNoReq').checked ? 10 : -999};
  const {gear, unknown} = gearFromBlizzard(engine, char.equipment);
  const t0 = performance.now();
  const a = engine.analyze(gear, prof, ctx);
  const ms = Math.round(performance.now() - t0);
  $('results').hidden = false;

  // Summary
  const p = char.profile; const tot = a.base.totals.stats; const hit = tot.HitRating || 0;
  const capR = prof.capRating;
  let html = '<div class="who">' + esc(p.name) + ' ' + esc(p.surname || '') + '</div>';
  html += '<div class="chips"><span class="chip cy">Level ' + p.level + '</span><span class="chip">' + esc(CLASSES[state.classId]?.name) + '</span><span class="chip gr">' + esc(cap(state.specKey.split('/')[1])) + '</span><span class="chip">' + esc(p.faction?.name || '') + '</span>' + (p.ruleset ? '<span class="chip">' + esc(p.ruleset.name) + ' ruleset</span>' : '') + (char.sample ? '<span class="chip go">SAMPLE DATA</span>' : '') + '</div>';
  if (state.level !== p.level) html += '<div class="banner">Planning for level ' + state.level + ' (your character is ' + p.level + ').</div>';
  html += '<div>Gear score <b class="cy">' + a.base.ep.toFixed(1) + '</b> <span class="hint">(points from WoWSims stat weights: ' + esc(prof.presetName) + ')</span></div>';
  html += '<div>Full upgrade plan below adds <b class="gr">' + pct(a.planGainPct) + '</b></div>';
  if (capR != null) {
    html += '<div style="margin-top:8px">Hit ' + (hit / engine.HIT).toFixed(1) + '% of ' + capR / engine.HIT + '% cap (from gear)</div><div class="meter"><i style="width:' + Math.min(100, hit / capR * 100) + '%"></i></div>';
  } else html += '<div class="hint">No hit cap applied for this spec (WoWSims states none for its weights).</div>';
  if (prof.placeholder) html += '<div class="banner">PLACEHOLDER: WoWSims Forever has no stat weights for this spec yet, so this list ranks by healing power only. Treat it as rough.</div>';
  if (unknown.length) html += '<div class="banner">Not in the WoWSims item list, scored from Blizzard\'s stats: ' + esc(unknown.join(', ')) + '</div>';
  html += '<div class="hint">Weights: <a href="https://github.com/wowsims/forever/blob/' + engine.meta.commit + '/' + esc(prof.file || '') + (prof.line ? '#L' + prof.line : '') + '" target="_blank" rel="noopener">' + esc(prof.file || 'n/a') + '</a> · analysed in ' + ms + ' ms</div>';
  $('summary').innerHTML = html;

  // Picks
  $('picksHint').textContent = a.picks.length ? 'Each gain is what that one piece adds if you swap it in today and change nothing else (share of your current gear score).' : 'Nothing better found for your level and filters.';
  $('picks').innerHTML = a.picks.map(k => '<li><div class="slotname">' + esc(SLOT_LABEL[k.slot]) + (k.replaced ? ' · replaces ' + esc(k.replaced.n) : ' · empty slot') + '</div><div class="pick-head">' + link(k.item) + '<span class="gain">' + pct(k.pct) + '</span></div><div class="why">' + esc(k.reason) + '</div></li>').join('');

  // Slots
  const groupLabel = {FINGER: 'Rings', TRINKET: 'Trinkets'};
  $('slots').innerHTML = a.rankings.map(rk => {
    const now = rk.slots.map(s => gear[s]?.n).filter(Boolean).join(' + ') || 'empty';
    const rows = rk.rows.slice(0, 15).map(r => '<tr class="' + (r.worn ? 'worn' : '') + '"><td><span class="tier ' + r.tier + '">' + r.tier + '</span></td><td>' + link(r.item) + (r.worn ? ' <span class="chip go">worn</span>' : '') + '<span class="src">' + esc(srcLine(r.item)) + '</span></td><td class="num ' + (r.gain > 1e-6 ? 'pos' : r.gain < -1e-6 ? 'neg' : 'zero') + '">' + (r.worn ? '—' : pct(r.pct)) + '</td></tr>').join('');
    const openIt = new URLSearchParams(location.search).get('open') === rk.group;
    return '<details' + (openIt ? ' open' : '') + '><summary><span class="s-name">' + esc(groupLabel[rk.group] || SLOT_LABEL[rk.group]) + ' <span class="hint">(' + rk.rows.length + ')</span></span><span class="s-now">' + esc(now) + '</span></summary>' + (rows ? '<table>' + rows + '</table>' : '<p class="hint">No items for your class and level here.</p>') + '</details>';
  }).join('');

  // Worn + sets
  $('worn').innerHTML = SLOTS.map(s => '<li><span class="slotname">' + SLOT_LABEL[s] + '</span><span>' + (gear[s] ? link(gear[s]) : '<span class="zero">empty</span>') + '</span></li>').join('');
  const sb = a.base.totals.activeBonuses;
  const counts = a.base.totals.setCount;
  $('setsBox').innerHTML = Object.keys(counts).length ? '<h3 style="margin:14px 0 6px;font-size:16px">Sets</h3>' + Object.entries(counts).map(([sid, n]) => {
    const s = engine.sets[sid];
    if (!s) return '<p class="hint">Set ' + sid + ': ' + n + ' pieces (bonus not in WoWSims auto-parsed list; not scored).</p>';
    return '<p><b>' + esc(s.name) + '</b> · ' + n + ' worn<br>' + s.bonuses.map(b => '<span class="' + (n >= b.pieces ? 'gr' : 'zero') + '">(' + b.pieces + ') ' + esc(b.text) + (b.valued ? '' : ' <i>(not scored)</i>') + '</span>').join('<br>') + '</p>';
  }).join('') : '';

  window.WH?.Tooltips?.refreshLinks?.();
}
function srcLine(it) {
  const bits = [];
  bits.push(it.rl > 1 ? 'Req. ' + it.rl : 'No level req.'); bits.push('ilvl ' + it.il);
  if (it.dps) bits.push(it.dps.toFixed(1) + ' dps');
  if (it.src?.length) bits.push(it.src[0].t);
  return bits.join(' · ');
}

$('lookupForm').addEventListener('submit', lookup);
$('sampleBtn').addEventListener('click', loadSample);
$('spec').addEventListener('change', e => { state.specKey = e.target.value; fillPresets(); render(); });
$('preset').addEventListener('change', e => { state.preset = +e.target.value; render(); });
$('showNoReq').addEventListener('change', render);
$('level').addEventListener('change', e => { if (char) { state.level = Math.max(1, Math.min(60, +e.target.value || char.profile.level)); render(); } });

await loadData();
fillSpecs();
const qp = new URLSearchParams(location.search);
if (qp.get('spec')) { const k = 'shaman/' + qp.get('spec'); if (engine.weights[k]) state.specKey = k; fillSpecs(); }
if (qp.has('sample') || !WORKER_URL) loadSample();
