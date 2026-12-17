// BiS page: pre-raid/raid and faction toggles, an owned-gear checklist saved in this browser, and "next stop" from what is still missing.
(() => {
  const LS = 'mnu-bis-owned-v1';
  let owned = {}; try { owned = JSON.parse(localStorage.getItem(LS) || '{}'); } catch { owned = {}; }
  const st = {list: 'pre', fac: document.querySelector('[data-vfac].on')?.dataset.vfac || '1'};
  const views = [...document.querySelectorAll('.view')];
  const cur = () => document.getElementById('v-' + st.list + '-' + st.fac) || views[0];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  function paint() {
    views.forEach(v => { v.hidden = v !== cur(); });
    document.querySelectorAll('[data-vlist]').forEach(b => b.classList.toggle('on', b.dataset.vlist === st.list));
    document.querySelectorAll('[data-vfac]').forEach(b => b.classList.toggle('on', b.dataset.vfac === st.fac));
    document.querySelectorAll('input[data-own]').forEach(i => { i.checked = !!owned[i.dataset.own]; i.closest('.get').classList.toggle('owned', i.checked); });
    // Next stop: the place holding the most best-in-slot pieces you still need (guaranteed sources win ties).
    const need = new Map(); let missing = 0;
    for (const tr of cur().querySelectorAll('tr[data-slot]')) {
      const gets = [...tr.querySelectorAll('.get')];
      if (gets.some(g => owned[g.dataset.id] && g.dataset.bis)) continue; // slot done
      const g = gets.find(x => x.dataset.bis); if (!g) continue;
      missing++;
      if (g.dataset.kind === 'random') continue;
      const k = g.dataset.place; if (!need.has(k)) need.set(k, {place: k, kind: g.dataset.kind, items: []});
      need.get(k).items.push(g.querySelector('.iname').textContent);
    }
    const sure = k => ['quest', 'vendor', 'crafted', 'rep', 'pvp'].includes(k) ? 1 : 0;
    const best = [...need.values()].sort((a, b) => b.items.length - a.items.length || sure(b.kind) - sure(a.kind))[0];
    const el = document.getElementById('nextstop');
    if (!missing) el.innerHTML = '<b class="gr">Every slot done.</b> You own a best-in-slot piece everywhere on this list.';
    else el.innerHTML = '<b>Next stop: ' + (best ? esc(best.place) + '</b> · ' + best.items.length + ' of your ' + missing + ' missing BiS piece' + (missing === 1 ? '' : 's') + ': ' + best.items.map(esc).join(', ') : 'world drops</b>') + '<div class="tiny muted">Tick “I have it” on pieces you own; saved in this browser only.</div>';
    if (window.$WowheadPower?.refreshLinks) try { window.$WowheadPower.refreshLinks(); } catch {}
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.vlist) { st.list = b.dataset.vlist; paint(); }
    if (b.dataset.vfac) { st.fac = b.dataset.vfac; paint(); }
  });
  document.addEventListener('change', e => {
    const i = e.target; if (!i.dataset?.own) return;
    if (i.checked) owned[i.dataset.own] = 1; else delete owned[i.dataset.own];
    try { localStorage.setItem(LS, JSON.stringify(owned)); } catch {}
    paint();
  });
  paint();
})();
