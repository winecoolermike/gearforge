// MyNextUpgrade API proxy for Blizzard's WoW Forever API (Cloudflare Worker, free plan).
// Secrets (set with wrangler, never in code or the browser): BLIZZARD_CLIENT_ID, BLIZZARD_CLIENT_SECRET
// Vars (wrangler.toml): ALLOWED_ORIGINS = comma list of sites allowed to read responses.
//
// Routes:
//   GET /api/character?region=us&slug=first-surname   -> { profile, equipment, specializations, fetched }  (cached 10 min)
//   GET /api/health                                   -> { ok: true }
// Namespaces are undocumented by Blizzard (community-confirmed Nov 2026): profile-forever-{region},
// static-forever-{region}, dynamic-forever-{region}. Keep them in one place so they are easy to change.

const REGIONS = new Set(['us', 'eu', 'kr', 'tw']);
const NS = (kind, region) => kind + '-forever-' + region;
const SLUG_RE = /^[\p{Ll}]{2,12}-[\p{Ll}'-]{2,24}$/u;
const CACHE_SECONDS = 600;
const CACHE_VERSION = 'v2'; // bump when the response shape changes, so old cached answers are not served

let tokenCache = { token: null, exp: 0 }; // per-isolate memory cache

async function getToken(env) {
  const now = Date.now();
  if (tokenCache.token && now < tokenCache.exp - 60_000) return tokenCache.token;
  const res = await fetch('https://oauth.battle.net/token', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + btoa(env.BLIZZARD_CLIENT_ID + ':' + env.BLIZZARD_CLIENT_SECRET),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new HttpError(502, 'Blizzard token request failed (' + res.status + ')');
  const j = await res.json();
  tokenCache = { token: j.access_token, exp: now + j.expires_in * 1000 };
  return j.access_token;
}

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

async function blizzard(env, region, path, kind) {
  const token = await getToken(env);
  const url = 'https://' + region + '.api.blizzard.com' + path + (path.includes('?') ? '&' : '?') + 'namespace=' + NS(kind, region) + '&locale=en_US';
  const res = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
  if (res.status === 404) throw new HttpError(404, 'Character not found (they appear from level 10, after logging out)');
  if (res.status === 429) throw new HttpError(429, 'Blizzard is rate-limiting us, try again in a minute');
  if (!res.ok) throw new HttpError(502, 'Blizzard API error ' + res.status);
  return res.json();
}

function corsHeaders(req, env) {
  const origin = req.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const h = { 'Vary': 'Origin' };
  if (allowed.includes(origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Methods'] = 'GET, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Content-Type';
    h['Access-Control-Max-Age'] = '86400';
  }
  return { headers: h, allowed: allowed.includes(origin) };
}

function json(body, status, extra) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...extra } });
}

// Keep only what the site needs (smaller, and we pass on no account data).
// Item levels are passed through when Blizzard sends them (Forever's profile currently leaves them out).
function trimProfile(p) {
  return {
    name: p.name, surname: p.surname, level: p.level,
    faction: p.faction, race: p.race && { id: p.race.id, name: p.race.name },
    character_class: p.character_class && { id: p.character_class.id, name: p.character_class.name },
    ruleset: p.ruleset && { id: p.ruleset.id, name: p.ruleset.name },
    average_item_level: p.average_item_level ?? null, equipped_item_level: p.equipped_item_level ?? null,
    last_login_timestamp: p.last_login_timestamp ?? null,
  };
}
function trimEquipment(e) {
  return {
    equipped_items: (e.equipped_items || []).map(i => ({
      item: { id: i.item?.id }, slot: i.slot, name: i.name, quality: i.quality,
      level: i.level ?? null,
      inventory_type: i.inventory_type && { type: i.inventory_type.type, name: i.inventory_type.name },
      item_class: i.item_class && { id: i.item_class.id, name: i.item_class.name },
      item_subclass: i.item_subclass && { id: i.item_subclass.id, name: i.item_subclass.name },
      bonus_list: i.bonus_list, unique_equipped: i.unique_equipped,
      armor: i.armor && { value: i.armor.value },
      requirements: i.requirements, stats: i.stats, weapon: i.weapon, spells: i.spells,
      set: i.set && { item_set: i.set.item_set, effects: i.set.effects },
      enchantments: i.enchantments,
    })),
    equipped_item_sets: (e.equipped_item_sets || []).map(s => ({
      item_set: s.item_set && { id: s.item_set.id, name: s.item_set.name },
      items: (s.items || []).map(x => ({ id: x.item?.id, is_equipped: !!x.is_equipped })),
      effects: s.effects,
    })),
  };
}
// Talent trees: which tree has the most points is the spec. Points per tree come from the talents in each tree.
function trimSpecializations(s) {
  if (!s) return null;
  const groups = (s.specialization_groups || []).map(g => ({
    is_active: !!g.is_active,
    specializations: (g.specializations || []).map(t => ({
      id: t.specialization?.id, name: t.specialization?.name || t.specialization_name,
      spent_points: t.spent_points ?? (t.talents || []).reduce((a, x) => a + (x.talent_rank || 0), 0),
      talents: (t.talents || []).map(x => ({ name: x.talent?.name, rank: x.talent_rank })),
    })),
  }));
  const active = groups.find(g => g.is_active) || groups[0];
  let primary = null;
  if (active) for (const t of active.specializations) if (t.spent_points > 0 && (!primary || t.spent_points > primary.spent_points)) primary = t;
  return {
    groups,
    primary: primary && { id: primary.id, name: primary.name, spent_points: primary.spent_points },
    points: active ? active.specializations.map(t => t.spent_points || 0) : [],
    tree_names: active ? active.specializations.map(t => t.name) : [],
  };
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: cors.allowed ? 204 : 403, headers: cors.headers });
    if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405, cors.headers);
    // Browsers from other sites get no CORS header, so they cannot read responses. Direct (no Origin) calls are allowed for testing.
    if (req.headers.get('Origin') && !cors.allowed) return json({ error: 'Origin not allowed' }, 403, cors.headers);

    try {
      if (url.pathname === '/api/health') return json({ ok: true }, 200, cors.headers);
      if (url.pathname === '/api/character') {
        const region = (url.searchParams.get('region') || 'us').toLowerCase();
        const slug = (url.searchParams.get('slug') || '').toLowerCase();
        if (!REGIONS.has(region)) throw new HttpError(400, 'Unknown region');
        if (!SLUG_RE.test(slug)) throw new HttpError(400, 'Use first-surname, e.g. sample-stormcaller');

        const cacheKey = new Request('https://cache.gearforge/character/' + CACHE_VERSION + '/' + region + '/' + encodeURIComponent(slug));
        const cache = caches.default;
        const hit = await cache.match(cacheKey);
        if (hit) { const r = new Response(hit.body, hit); Object.entries(cors.headers).forEach(([k, v]) => r.headers.set(k, v)); r.headers.set('X-Cache', 'HIT'); return r; }

        const base = '/profile/wow/character/' + encodeURIComponent(slug);
        const [profile, equipment, specializations] = await Promise.all([
          blizzard(env, region, base, 'profile'),
          blizzard(env, region, base + '/equipment', 'profile'),
          blizzard(env, region, base + '/specializations', 'profile').catch(() => null),
        ]);
        const body = JSON.stringify({ profile: trimProfile(profile), equipment: trimEquipment(equipment), specializations: trimSpecializations(specializations), fetched: new Date().toISOString() });
        const toCache = new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=' + CACHE_SECONDS } });
        ctx.waitUntil(cache.put(cacheKey, toCache.clone()));
        return new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=' + CACHE_SECONDS, 'X-Cache': 'MISS', ...cors.headers } });
      }
      return json({ error: 'Not found' }, 404, cors.headers);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      return json({ error: err instanceof HttpError ? err.message : 'Server error' }, status, cors.headers);
    }
  },
};
