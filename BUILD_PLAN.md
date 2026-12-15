# GearForge — MVP build plan

## Goal
A free, mobile-first site where Jeff (or anyone) types a WoW Forever character's region + first name + surname and gets: their current gear scored for their spec, a "what to get, biggest gain first" list with a plain reason per pick, and slot-by-slot rankings for their level.

## Architecture ($0)
1. **Static site** on GitHub Pages (winecoolermike.github.io/gearforge): plain HTML/CSS/JS ES modules, no build step. Why: nothing to install or break, loads fast on iPhone, free hosting, easy for any agent to edit.
2. **Data files** (site/data/*.json) built by tools/extract_wowsims.py from WoWSims Forever (MIT): items, sources, stat weights, set bonuses. Refreshed by re-running the script (later: a free GitHub Action on a weekly schedule).
3. **Cloudflare Worker** (free plan) at gearforge-api.<subdomain>.workers.dev: holds the Blizzard client ID/secret as Worker secrets, gets an OAuth token (client credentials), fetches profile + equipment from the profile-forever-{region} namespace, caches 10 min, CORS only for winecoolermike.github.io.
4. **Scoring engine in the browser** (site/js/engine.js): weighted stats, hit counted only up to the spec's cap, set bonuses by pieces worn, weapon DPS and stat procs valued, class/level/faction filters.
5. **Wowhead tooltips** (free script) for item hovers/taps.

## Data sources and why
- Blizzard Battle.net API: the only source of a character's real equipped gear (official).
- WoWSims Forever (MIT): purpose-built Forever simulator; has the item DB with sources and per-spec sim-measured stat weights. Open licence lets us reuse with credit.
- Wowhead Forever tooltips: standard, free, already supports the Forever item set.
- Community API notes (mhuijskens.com, Blizzard API forum): the only place the undocumented Forever namespaces are written down.

## Milestones
- **M1 — Prototype (done, local):** sample level-21 shaman, scoring engine, upgrade list with reasons, slot tiers, tooltips, credits, Worker code + README. Screenshots in screenshots-mobile/.
- **M2 — Live lookup:** Jeff creates Blizzard client → deploy Worker → set WORKER_URL → test with Jeff's own character → confirm the equipment JSON shape and fix any differences.
- **M3 — Publish:** create GitHub repo gearforge, push site/, turn on Pages. Share link with Jeff only.
- **M4 — Accuracy:** hand-written WoWSims set bonuses, talent hit, enchants, random-suffix items, weapon procs by sim, unique-equipped groups, mage/warlock/feral weights.
- **M5 — Extras:** soft-reserve list per raid, AH prices (dynamic-forever ruleset auctions via the Worker, cached hourly), "unlocks in your next 5 levels", Hyjal/reputation filters.

## What's free
GitHub Pages (free public repo), Cloudflare Workers free plan (100k requests/day; we cache), Blizzard API (free developer client), Wowhead tooltip script (free), WoWSims data (MIT). Total: $0. Optional custom domain on Cloudflare would cost money — not planned without Jeff's OK.

## Jeff's checklist (only Jeff can do these; never paste secrets in chat)
1. Go to https://develop.battle.net and sign in with your Battle.net account (accept the API terms if asked).
2. Open https://develop.battle.net/access/clients → **Create Client**. Name: GearForge. Redirect URLs: leave empty (or https://winecoolermike.github.io/gearforge/). "Intended use": "Free fan site that shows WoW Forever gear upgrades." Save.
3. Copy the **Client ID** and **Client Secret** into your password manager. Don't send them to any bot or chat.
4. In Cloudflare (your existing account): **Workers & Pages → Create → Worker**, name it gearforge-api, deploy the hello-world, then **Edit code** and paste worker/src/index.js (or run npx wrangler deploy from the worker folder).
5. In that Worker: **Settings → Variables and Secrets → Add**: type **Secret**, name BLIZZARD_CLIENT_ID, paste the ID; again for BLIZZARD_CLIENT_SECRET. Add a **Text** variable ALLOWED_ORIGINS = https://winecoolermike.github.io. Deploy.
   (Terminal alternative: npx wrangler secret put BLIZZARD_CLIENT_ID and npx wrangler secret put BLIZZARD_CLIENT_SECRET.)
6. Tell GearForge in chat only the Worker URL (e.g. https://gearforge-api.yourname.workers.dev) — not the secrets.
7. Say OK for GearForge to create a public GitHub repo **winecoolermike/gearforge** and turn on GitHub Pages (Settings → Pages → Deploy from branch main, folder / or /site). Or create the empty repo yourself.
8. Log in once on your shaman and log out, so Blizzard's API has your latest gear (characters show from level 10).
9. Tell GearForge your character's first name + surname + region so we can test the live lookup.
