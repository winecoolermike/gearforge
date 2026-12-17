// Builds static, crawlable level-60 BiS pages: site/bis/index.html and site/bis/<spec>-<class>/index.html
// Usage: node tools/build_bis.mjs   (re-run after a data refresh; output is committed)
import fs from 'node:fs';
import { Engine, SLOT_LABEL, CLASSES } from '../site/js/engine.js';
import { Planner, setupsFor, SETUPS, ARMOR_NAME } from '../site/js/planner.js';
import { placeOf, KIND_INFO, enchantPicks, enchantSource, enchantShort, priority, esc } from '../site/js/extras.js';
globalThis.performance ??= { now: () => Date.now() };
const root = new URL('../site/', import.meta.url);
const L = n => JSON.parse(fs.readFileSync(new URL('data/' + n + '.json', root)));
const meta = L('meta');
// Only items with a listed source: a BiS list should never send you after something nobody can say where to get.
const e = new Engine({items: L('items').filter(i => i.src?.length), specs: L('specs'), races: L('races'), sets: L('sets'), meta});
const p = new Planner(e); const ench = L('enchants');
const SITE = 'https://mynextupgrade.com/';
const today = new Date().toISOString().slice(0, 10);
const LISTS = [['pre', 'Pre-raid BiS', ['dungeon', 'world', 'crafted', 'rep']], ['raid', 'Raid BiS', ['dungeon', 'world', 'crafted', 'rep', 'raid']]];
const FACTIONS = [[1, 'Alliance'], [2, 'Horde']];
const slugOf = (sp, cls) => sp.key.split('/')[1] + '-' + cls.name.toLowerCase();

const icon = it => it.ic ? '<img class="ic q' + (it.q || 1) + '" src="https://wow.zamimg.com/images/wow/icons/medium/' + esc(it.ic) + '.jpg" alt="" loading="lazy" width="36" height="36">' : '<span class="ic none"></span>';
const link = it => '<a class="iname q' + it.q + '" href="https://www.wowhead.com/forever/item=' + it.id + '" target="_blank" rel="noopener" data-wh-rename-link="false"' + (it.ic ? ' data-wh-icon-added="true"' : '') + '>' + esc(it.n) + '</a>';

function head({title, desc, path, extraLd}) {
  const url = SITE + path;
  const ld = {'@context': 'https://schema.org', '@graph': [
    {'@type': 'WebPage', '@id': url + '#page', url, name: title, description: desc, inLanguage: 'en', isPartOf: {'@id': SITE + '#website'}},
    {'@type': 'BreadcrumbList', itemListElement: [{'@type': 'ListItem', position: 1, name: 'MyNextUpgrade', item: SITE}, {'@type': 'ListItem', position: 2, name: 'BiS lists', item: SITE + 'bis/'}, ...(extraLd ? [{'@type': 'ListItem', position: 3, name: extraLd, item: url}] : [])]},
  ]};
  const depth = path.split('/').filter(Boolean).length;
  const up = '../'.repeat(depth);
  return '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n<meta name="theme-color" content="#070d1f">\n'
    + '<title>' + esc(title) + '</title>\n<meta name="description" content="' + esc(desc) + '">\n<meta name="robots" content="index, follow, max-image-preview:large">\n<link rel="canonical" href="' + url + '">\n'
    + '<link rel="icon" type="image/png" sizes="64x64" href="' + up + 'img/icon-64.png">\n'
    + '<meta property="og:type" content="website">\n<meta property="og:site_name" content="MyNextUpgrade">\n<meta property="og:url" content="' + url + '">\n<meta property="og:title" content="' + esc(title) + '">\n<meta property="og:description" content="' + esc(desc) + '">\n<meta property="og:image" content="' + SITE + 'img/og-image.png">\n<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:title" content="' + esc(title) + '">\n<meta name="twitter:description" content="' + esc(desc) + '">\n<meta name="twitter:image" content="' + SITE + 'img/og-image.png">\n'
    + '<script type="application/ld+json">' + JSON.stringify(ld) + '<\/script>\n'
    + '<link rel="stylesheet" href="' + up + 'css/style.css">\n<script>const whTooltips = {colorLinks: true, iconizeLinks: true, renameLinks: false, iconSize: \'small\'};<\/script>\n<script src="https://wow.zamimg.com/js/tooltips.js" defer><\/script>\n</head>\n<body>\n'
    + '<header class="top"><div class="topbar"><a class="brand" href="' + up + '"><span class="logo" aria-hidden="true">⚒</span><span>MyNext<b>Upgrade</b></span></a><nav class="topnav" aria-label="Site"><a href="' + up + '">Upgrade finder</a><a href="' + up + 'bis/"' + ' aria-current="page">BiS lists</a></nav></div>';
}
function foot(up) {
  return '<footer><p>Items, sources, enchants, stat weights and set bonuses: <a href="https://github.com/wowsims/forever">WoWSims Forever</a> (MIT licence), data version ' + meta.commit.slice(0, 7) + ' (' + meta.commitDate.slice(0, 10) + '). Tooltips and item icons: <a href="https://www.wowhead.com/forever">Wowhead</a>. Character lookups on the upgrade finder: <a href="https://develop.battle.net/">Blizzard Battle.net API</a>.</p>'
    + '<p>World of Warcraft and Blizzard are trademarks of Blizzard Entertainment, Inc. MyNextUpgrade is a fan site and is not affiliated with Blizzard. Free, no ads, no sign-in; your checklist stays in your own browser.</p></footer>\n';
}

function view(sp, cls, faction, list) {
  const race = e.racesFor(faction, cls.id)[0];
  if (!race) return null;
  const prof = e.profile(sp.key, 0, race.key);
  const sources = new Set(list[2]);
  const setups = setupsFor(cls.id, 60);
  const ctx0 = {classId: cls.id, level: 60, faction, sources, armor: 'nocloth', owned: new Set(), setup: setups[0]};
  let a = p.analyze({}, prof, ctx0);
  const bestSetup = a.setups[0]?.setup || setups[0];
  if (bestSetup !== ctx0.setup) a = p.analyze({}, prof, {...ctx0, setup: bestSetup});
  const top = Math.max(a.best.ep, 1e-6);
  let h = '';
  // Weapon setups
  if (a.setups.length > 1) {
    const t = a.setups[0].ep;
    h += '<h3>Two-hand vs one-hand: weapon setups compared</h3><table class="wtable"><thead><tr><th>Setup</th><th>Best weapons</th><th class="r">vs best</th></tr></thead><tbody>'
      + a.setups.map(s => '<tr><td><b>' + SETUPS[s.setup].label + '</b></td><td>' + [s.mh, s.oh].filter(Boolean).map(link).join(' + ') + '</td><td class="r ' + (s.ep >= t - 1e-9 ? 'gr' : 'muted') + '">' + (s.ep >= t - 1e-9 ? 'best' : '−' + ((t - s.ep) / Math.max(t, 1e-6) * 100).toFixed(1) + '%') + '</td></tr>').join('') + '</tbody></table>';
  }
  h += '<h3>Best in slot, with two backups</h3><table class="bis-tbl"><thead><tr><th>Slot</th><th>Items, best first</th></tr></thead><tbody>';
  for (const rk of a.rankings) {
    const n = rk.slots.length > 1 ? 4 : 3;
    const rows = rk.rows.slice(0, n);
    if (!rows.length) continue;
    h += '<tr data-slot="' + esc(rk.label) + '"><td class="slot">' + esc(rk.label) + '</td><td><div class="pick3">' + rows.map((r, i) => {
      const pl = placeOf(r.item, faction, sources) || {kind: 'random', place: 'Random world drops', what: ''};
      const src = (pl.kind === 'random' ? 'No listed source (often a world drop)' : esc(pl.place) + ' · ' + esc(pl.what));
      return '<div class="get" data-id="' + r.item.id + '" data-place="' + esc(pl.place) + '" data-kind="' + pl.kind + '"' + (i < (n === 4 ? 2 : 1) ? ' data-bis="1"' : '') + '>' + icon(r.item) + '<div>' + link(r.item) + ' <span class="tier t-' + r.tier.toLowerCase() + '">' + r.tier + '</span>' + (r.item.set ? ' <span class="tag set">SET</span>' : '') + '<div class="src"><span class="tag k-' + pl.kind + '">' + KIND_INFO[pl.kind].label + '</span> ' + src + (r.item.rl > 1 ? ' · level ' + r.item.rl : '') + '</div><label class="have"><input type="checkbox" data-own="' + r.item.id + '"> I have it</label></div></div>';
    }).join('') + '</div></td></tr>';
  }
  h += '</tbody></table>';
  // Enchants
  const en = enchantPicks(e, ench, a.best.set, prof, {classId: cls.id, setup: bestSetup, level: 60}, 1);
  if (en.length) h += '<h3>Enchants for this set</h3><div class="egrid">' + en.map(r => { const x = r.rows[0].en; return '<div class="ench"><div class="slbl">' + esc(SLOT_LABEL[r.slot]) + '</div><div class="get">' + icon({ic: x.ic, q: x.q}) + '<div><a class="iname q' + (x.q || 1) + '" href="https://www.wowhead.com/forever/' + (x.item && !/^Enchant /.test(x.n) ? 'item=' + x.item : 'spell=' + x.sp) + '" target="_blank" rel="noopener" data-wh-rename-link="false" data-wh-icon-added="true">' + esc(enchantShort(x)) + '</a> <span class="gr small">+' + (r.rows[0].gain / Math.max(r.base, 1e-6) * 100).toFixed(1) + '%</span><div class="src">' + esc(enchantSource(x, faction)) + '</div></div></div></div>'; }).join('') + '</div>';
  return {html: h, race, setup: bestSetup, best: a.best};
}

function specPage(cls, sp) {
  const slug = slugOf(sp, cls), who = sp.name + ' ' + cls.name, path = 'bis/' + slug + '/';
  const title = 'WoW Forever ' + who + ' BiS List: Pre-Raid & Raid Gear | MyNextUpgrade';
  const desc = 'WoW Forever ' + who + ' BiS list for level 60: pre-raid BiS and raid BiS for every slot with two backups, where each drops, two-hand vs one-hand weapons, enchants and stat priority.';
  const prof = e.profile(sp.key, 0);
  const src = prof.source === 'fallback' ? '<p class="small"><b class="go">Fallback weights, not simulated.</b> WoWSims has no stat weights for ' + esc(who) + ' yet, so this list uses weights built from similar specs and Wowhead\'s stat order. Treat it as a rough guide.</p>' : '<p class="small"><span class="chip badge ' + prof.source + '">' + (prof.source === 'sim' ? 'Simulated by WoWSims' : 'WoWSims preset weights') + '</span></p>';
  let views = '', first = true, races = {};
  for (const [f, fname] of FACTIONS) for (const list of LISTS) {
    const v = view(sp, cls, f, list); if (!v) continue;
    races[f] = v.race.name;
    views += '<section class="view" id="v-' + list[0] + '-' + f + '" data-list="' + list[0] + '" data-fac="' + f + '"' + (first ? '' : ' hidden') + '><h2>' + esc(who) + ' ' + list[1].toLowerCase().replace('bis', 'BiS') + ' <span class="cy">(' + fname + ')</span></h2>' + v.html + '</section>';
    first = false;
  }
  const pr = priority(prof);
  let h = head({title, desc, path, extraLd: who + ' BiS'});
  h += '<nav class="crumbs"><a href="../../">Home</a> › <a href="../">BiS lists</a> › ' + esc(who) + '</nav>';
  h += '<h1 class="h1">WoW Forever ' + esc(who) + ' BiS list</h1>';
  h += '<p class="intro">The best level 60 gear for ' + esc(who) + 's in WoW Forever, slot by slot: a pre-raid BiS list from dungeons, quests, crafting and reputation, and a raid BiS list once raids are in reach. Tick what you own and the page tells you where to go next.</p></header>\n<main>\n';
  h += '<section class="card"><div class="toggles"><div class="seg" role="group" aria-label="List"><button type="button" class="segbtn on" data-vlist="pre">Pre-raid</button><button type="button" class="segbtn" data-vlist="raid">Raid</button></div>'
    + '<div class="seg" role="group" aria-label="Faction">' + FACTIONS.filter(([f]) => races[f]).map(([f, n], i) => '<button type="button" class="segbtn' + (i ? '' : ' on') + '" data-vfac="' + f + '">' + n + '</button>').join('') + '</div>'
    + '<a class="ghost-link" href="../../?class=' + cls.id + '&amp;spec=' + sp.key.split('/')[1] + '&amp;level=60&amp;gear=empty">Plan from your own gear →</a></div>'
    + '<div class="nextstop" id="nextstop" style="margin-top:12px"></div></section>';
  h += '<div class="layout"><aside class="side"><section class="card"><h2>Stat priority</h2><p class="small muted">Value per point for ' + esc(who) + ' at level 60. Capped stats only count up to the cap.</p><ol class="prio">' + pr.rows.map(r => '<li><span class="pbar" style="--w:' + Math.max(8, Math.round(r.rel * 100)) + '%"></span><span class="pl">' + esc(r.label[0].toUpperCase() + r.label.slice(1)) + (r.capped ? ' <small>(to the cap)</small>' : '') + '</span></li>').join('') + '</ol>' + src
    + '<p class="small muted">Scored for a ' + esc(Object.entries(races).map(([f, r]) => r).join(' / ')) + ' (racials included), with hit counted only up to the raid cap and set bonuses by pieces worn. No cloth for classes that wear heavier armor. Items with no listed source in the data are left out.</p>'
    + '<p class="small"><a href="../">All WoW Forever BiS lists</a></p></section></aside>';
  h += '<div class="mainc card">' + views + '</div></div>\n';
  h += '<section class="card"><h2>About this ' + esc(who) + ' BiS list</h2><div class="faq"><h3>How is the ' + esc(who) + ' BiS list chosen?</h3><p>Every item a level 60 ' + esc(who) + ' can use is scored with ' + (prof.source === 'fallback' ? 'fallback stat weights' : 'WoWSims Forever stat weights') + ' and placed into a whole set, so hit is only counted up to the cap and set bonuses count by pieces worn. The weapon table compares a two-hander against one-hand setups as full packages.</p>'
    + '<h3>What is pre-raid BiS in WoW Forever?</h3><p>Pre-raid BiS is the best gear you can get without raiding: dungeon drops, quest rewards, crafted gear and reputation rewards. The raid list adds raid drops and raid quest rewards.</p>'
    + '<h3>Does the checklist save?</h3><p>Yes, in your own browser only. Tick “I have it” on anything you own; the box at the top then names the place with the most best-in-slot pieces you still need.</p></div></section>';
  h += '</main>\n' + foot() + '<script src="../bis.js" defer><\/script>\n</body>\n</html>\n';
  fs.mkdirSync(new URL(path, root), {recursive: true});
  fs.writeFileSync(new URL(path + 'index.html', root), h);
  return {slug, who, cls, sp, source: prof.source};
}

const pages = [];
const t0 = Date.now();
for (const cls of e.classList()) for (const sp of cls.specs) { pages.push(specPage(cls, sp)); process.stdout.write('.'); }
// Index page
{
  const title = 'WoW Forever BiS Lists: Pre-Raid & Raid BiS for Every Spec | MyNextUpgrade';
  const desc = 'WoW Forever BiS lists for all 9 classes and 27 specs: level 60 pre-raid BiS and raid BiS, top three items per slot, weapons, enchants and a checklist.';
  let h = head({title, desc, path: 'bis/'});
  h += '<nav class="crumbs"><a href="../">Home</a> › BiS lists</nav><h1 class="h1">WoW Forever BiS lists for every class and spec</h1><p class="intro">Level 60 pre-raid BiS and raid BiS for all 27 specs, each slot with two backups and where to get them. Still leveling? The <a href="../">upgrade finder</a> plans gear for any level from your own character.</p></header>\n<main>\n<div class="bis-cls">';
  for (const cls of e.classList()) h += '<section class="card"><h2>' + esc(cls.name) + '</h2><ul>' + pages.filter(x => x.cls.id === cls.id).map(x => '<li><a href="' + x.slug + '/">' + esc(x.who) + ' BiS' + (x.source === 'fallback' ? ' <sup class="go" title="Fallback weights, not simulated">*</sup>' : '') + '</a></li>').join('') + '</ul></section>';
  h += '</div><p class="small muted">* Fallback weights, not simulated: WoWSims has no weights for that spec yet.</p></main>\n' + foot() + '</body>\n</html>\n';
  fs.writeFileSync(new URL('bis/index.html', root), h);
}
// Sitemap
const urls = ['', 'bis/', ...pages.map(x => 'bis/' + x.slug + '/')];
fs.writeFileSync(new URL('sitemap.xml', root), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.map(u => '  <url>\n    <loc>' + SITE + u + '</loc>\n    <lastmod>' + today + '</lastmod>\n  </url>\n').join('') + '</urlset>\n');
console.log('\n' + pages.length + ' spec pages in ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
