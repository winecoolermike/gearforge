# GearForge — Research notes (phase 1)

Checked Monday Dec 14, 2026 (PST). Anything marked **UNCONFIRMED** needs a live check once Jeff's Blizzard client exists.

## 0. What "World of Warcraft: Forever" is
- A **new, separate, permanent WoW game** that Blizzard runs next to modern WoW and Classic. It is **not** a Classic Era progression realm. It's set in original Azeroth (after *Warcraft III Reforged: Forsaken Kingdom*, before Molten Core), level cap 60, with new zones/dungeons, a new race (Skyborne), housing decor and its own item IDs. It launched **Nov 4, 2026, 3:00 p.m. PST** and comes with a WoW subscription.
  - Source: Blizzard, "Carve a New Path with World of Warcraft: Forever" (Sep 12, 2026) — https://worldofwarcraft.blizzard.com/en-us/news/24302093 (official announcement; chosen because it's first-party).
  - Source: Blizzard, "World of Warcraft: Forever Now Live!" — https://worldofwarcraft.blizzard.com/en-us/news/24315820/world-of-warcraft-forever-goes-live-globally-4-november
- **No realms.** Players pick a *ruleset* (Normal, PvP, Roleplay, Roleplay-PvP; Hardcore later). Characters have a **first name + surname**, unique per region.
  - Source: Blizzard "New Player's Starter Guide" — https://worldofwarcraft.blizzard.com/en-us/news/24315280/new-players-starter-guide-welcome-to-world-of-warcraft-forever
- Confidence: **high** (first-party pages).

## 1. Blizzard API for Forever (namespace)
Blizzard has **not documented** a Forever API. Two independent community sources probed it and agree:

| Use | Namespace | Notes |
|---|---|---|
| Characters, guilds, account | profile-forever-{region} | Character path is realmless: /profile/wow/character/{first}-{surname} (lowercase). Sub-docs: /equipment, /specializations, /professions, /character-media, … Characters appear from **level 10**, after logout. |
| Items, classes, item sets, media | static-forever-{region} | Alias of static-1.60.1_70399-forever-{region} (versioned name will change with patches; the alias avoids tracking it). /data/wow/item/{id}, /data/wow/item-set/{id}, /data/wow/media/item/{id}. Icons on render.worldofwarcraft.com/forever/… |
| Rulesets, auction houses | dynamic-forever-{region} | Realm/connected-realm routes are 404. /data/wow/ruleset/index, /data/wow/ruleset/{id}/auctions/… (index path: one source says .../auctions/index, the other .../auctions/ with trailing slash — **UNCONFIRMED which works today**), /data/wow/ruleset/{id}/auctions/{houseId} and .../{houseId}/commodities. 15 AHs per ruleset (5 Alliance, 5 Horde, 5 Blackwater). No region-wide commodity market. |

- Hosts: normal regional hosts (us/eu/kr/tw.api.blizzard.com). Region ids 91 (US), 93 (EU), 92 (KR), 94 (TW); internal name "CAMWOW". KR had gaps early.
- Example: GET https://us.api.blizzard.com/profile/wow/character/{first}-{surname}/equipment?namespace=profile-forever-us&locale=en_US
- Sources (chosen because they show real request/response probes, dated, and agree with each other):
  - mhuijskens "WoW: Forever API notes" (checked 2026-11-05) — https://mhuijskens.com/WoWForever/Api/
  - Blizzard API forum thread "World of Warcraft: Forever API Namespace?" — https://us.forums.blizzard.com/en/blizzard/t/world-of-warcraft-forever-api-namespace/59774
  - Blizzard API forum thread "WoW: Forever API: what works so far, plus a TS client" (vman, maintainer of @pinta365/blizzard_api) — https://us.forums.blizzard.com/en/blizzard/t/wow-forever-api-what-works-so-far-plus-a-ts-client/60334
- **Equipment response shape**: assumed to match retail/classic (equipped_items[].item.id, slot.type, name, quality, level, requirements, stats[], weapon, set). **UNCONFIRMED for Forever** — the sources say the usual sub-documents "answer" but don't show the equipment body. The engine only needs item.id + slot.type and falls back to Blizzard's stats if an id isn't in WoWSims.
- Confidence: namespace **medium-high** (two independent probes + forum; not official). Equipment shape **medium**.

### OAuth (client credentials) — official
- POST https://oauth.battle.net/token, form grant_type=client_credentials, HTTP Basic auth client_id:client_secret. Token lasts ~24 h (expires_in 86399).
- Source: https://develop.battle.net/documentation/guides/using-oauth/client-credentials-flow (official docs).
- Clients are created at https://develop.battle.net/access/clients (Jeff must do this himself; free).
- Profile endpoints for *other* players' public characters work with a client-credentials token (per mhuijskens). The account list (/profile/user/wow) needs the user OAuth flow — not needed for GearForge.

## 2. WoWSims Forever (stat weights + item database)
- Repo: https://github.com/wowsims/forever — **MIT License** ("Copyright (c) 2022 wowsims team", file LICENSE). Site: https://wowsims.com/forever/. Created 2026-09-19. Chosen because it is the open-source simulator built specifically for Forever, keeps an item DB with sources, and publishes per-spec stat weights measured by simulation.
- Snapshot used: commit d739cb8e3429afdbf10bb7274eca918ec5fa8b6d (2026-12-14 12:52 PST). Recorded in research/commit.txt and site/data/meta.json.

| Data | Path | Format |
|---|---|---|
| Items (7,837), sources, zones, NPCs, factions, random suffixes, set-bonus proc rates | assets/database/db.json (also db.bin) | JSON. Item stats in scalingOptions["0"].stats keyed by the Stat enum number; weapons have weaponDamageMin/Max, unroundedDps, weaponSpeed; reqLvl, ilvl, setId/setName, itemEffects (procs/on-use with ppm or cooldown), sources (drop/quest/soldBy/crafted/rep/pvp), classAllowlist, factionRestriction, randomSuffixOptions. |
| Enums (Stat, ItemType, ArmorType, WeaponType, HandType, Class…) | proto/common.proto, proto/db.proto, proto/ui.proto (RepLevel) | protobuf |
| Stat weights (EP) per spec | ui/specs/<class>/<spec>/presets.ts → PresetUtils.makePresetEpWeights('Name', Stats.fromMap({...stats}, {...pseudo})) | TypeScript literals; pseudo stats include MainHandDps/OffHandDps/RangedDps |
| Rating conversions | ui/sim/constants/mechanics.ts | HIT_RATING_PER_HIT_PERCENT = 10, CRIT 14, HASTE 10, EXPERTISE 10; CHARACTER_LEVEL 60, BOSS_LEVEL 63 |
| Auto-parsed set bonuses (96 sets) | sim/common/forever/item_sets_auto_gen.go | Go source; each tier has a comment with the in-game text; commented-out tiers are not simulated |
| Hand-written set bonuses | sim/common/forever/items_sets.go, sim/<class>/item_sets.go | Go code — **not extracted yet** |

**Shaman weights extracted (exact values, ui/specs/shaman/*/presets.ts):**
- Elemental "Default": Int 0.19, Spirit 0.02, Spell Damage 1, Fire Damage 0.31, Nature Damage 0.69, Spell Penetration 1.81, Hit 1.18, Crit 0.61, Haste 1.23, MP5 0.04. Comment: "Hit is its value below the 17% cap."
- Enhancement "Pre-BiS": Str 2.2, Agi 1.54, Int 2.21, Spirit 0.28, AP 1, Hit 7.7, Crit 2.91, Haste 2.52, Expertise 5.02, ArPen 0.39, Spell Damage 1.38, Fire 0.69, Nature 0.69, Spell Pen 3.09; Main-hand DPS 14.44. Comment: gear "sits at the 8% melee hit cap".
- Restoration: **no weights in WoWSims** (spec.ts has epWeights: new Stats(), presets list empty). GearForge shows a clearly labelled placeholder (healing power only).

**Hit caps used** (only where WoWSims states them): Elemental 17% (170 rating), Enhancement 8%, Hunter 8%, Retribution 8% melee, Warrior DPS 8%. Other specs: no cap applied (flagged in UI). Talent hit is not read yet.

**All classes:** weights extracted for 10 of 18 spec files (balance, hunter, retribution, priest dps + healer, rogue, elemental, enhancement, warrior dps + prot). Not extracted: feral bear/cat (weights imported from another module), mage, warlock, druid resto, paladin holy/prot, shaman resto (none inline). Extraction: tools/extract_wowsims.py (re-run after downloading newer files into research/).

## 3. Wowhead tooltips
- Script: https://wow.zamimg.com/js/tooltips.js with const whTooltips = {colorLinks:true, iconizeLinks:true, renameLinks:false} defined first. Verified the script maps a "forever" data environment (CLASSICPLUS → "forever"), and Wowhead's Forever tooltip endpoint returns real Forever items (e.g. item 720 Brawler Gloves, ilvl 28, matching WoWSims).
- Link format: https://www.wowhead.com/forever/item={id}
- Docs: https://www.wowhead.com/forever/tooltips. Attribution: credit Wowhead in the footer (done). Free for fan sites; no key.

## 4. Cloudflare Worker (free) as the OAuth proxy
- Free plan: 100,000 requests/day — https://developers.cloudflare.com/workers/platform/limits/
- Secrets: wrangler secret put NAME (encrypted, not visible after saving) — https://developers.cloudflare.com/workers/configuration/secrets/
- Design (worker/src/index.js): GET /api/character?region=&slug= → gets/caches the OAuth token in memory, calls profile + equipment in parallel, trims the response, caches 10 min with the Cache API, returns CORS headers only for https://winecoolermike.github.io (ALLOWED_ORIGINS var). Validates region and slug. No KV/D1 needed (all free).
- Blizzard API throttling: published as 36,000 requests/hour and 100/second per client (from Blizzard's developer docs "Getting Started → Throttling"; the fetch of that section today returned only the heading, so treat the numbers as **UNCONFIRMED this week**).

## 5. Reference site (functional reference only)
https://nohitjerome.com/wow-forever/tools/upgrades/ — read for the feature list only (name+surname lookup, hit-capped scoring, set bonuses by pieces, proc/weapon values, upgrade list with reasons, slot tiers, soft-reserve, AH prices, next-5-levels). It sims every proc/set bonus with WoWSims itself; GearForge phase 1 uses WoWSims' published weights instead. No code, text or branding copied.
