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


## 6. All classes, specs and races (task 3, researched Dec 15, 2026)

Rule followed: do not assume Classic rules hold in Forever; every rule below has a Forever-specific source.

### 6.1 Classes and specs
Forever has the 9 Classic classes and 27 specs (Wowhead Forever class guides index:
https://www.wowhead.com/forever/guide/classes/ ).

### 6.2 Races and race/class combinations (incl. Skyborne)
Source of truth: Blizzard, "Create the Hero You Want to Be in World of Warcraft: Forever"
https://news.blizzard.com/en-us/article/24304075/create-the-hero-you-want-to-be-in-world-of-warcraft-forever
and "Meet the New Skyborne" https://news.blizzard.com/en-us/article/24302071/wow-forever-meet-the-new-skyborne .
Cross-checked with Wowhead "All Racials and Available Class-Race Combinations"
https://www.wowhead.com/forever/guide/new-race-class-combinations .

- Alliance: Human (Hunter, Mage, Paladin, Priest, Rogue, Warlock, Warrior); Dwarf (Hunter, Paladin, Priest, Rogue, Shaman, Warrior);
  Night Elf (Druid, Hunter, Priest, Rogue, Warrior); Gnome (Mage, Priest, Rogue, Warlock, Warrior);
  High Order Skyborne (Druid, Hunter, Mage, Rogue, Warrior).
- Horde: Orc (Hunter, Mage, Rogue, Shaman, Warlock, Warrior); Undead (Mage, Paladin, Priest, Rogue, Warlock, Warrior);
  Tauren (Druid, Hunter, Shaman, Warrior); Troll (Hunter, Mage, Priest, Rogue, Shaman, Warlock, Warrior);
  Windshaper Skyborne (Druid, Hunter, Rogue, Shaman, Warrior).
- New vs Classic: Gnome Priest, Human Hunter, Dwarf Shaman, Orc Mage, Troll Warlock, Undead Paladin, both Skyborne races.
  Paladins and shamans are no longer locked to one faction.
- Blizzard race ids for Skyborne (95 Alliance, 96 Horde) come from the WoWSims Forever proto (common.proto).

### 6.3 Racials
Sources: Wowhead combinations guide (above); Wowhead "Racial Ability Tuning Pass" (Oct 26, 2026, final launch values)
https://www.wowhead.com/forever/news/racial-ability-tuning-pass-for-wow-forever-383597 ;
WoWSims Forever sim/core/racials.go (commit below). Launch values: Human Ruthless +1% crit, Human Spirit +10% Spirit;
Dwarf Artisan's Precision +1% hit (Earth Fury removed); Tauren Endurance +5% health only; Orc Savage removed, Command +5% pet damage;
Skyborne Wind-Blessed +2% haste.

How GearForge uses them: a racial is scored only when it changes which item is better.
- modeled: Dwarf +1% hit = 10 hit rating added to your totals, so the hit cap is reached sooner (WoWSims HIT = 10 rating per 1%).
  Human Spirit x1.1 multiplies the Spirit weight. Tauren x1.05 Stamina/Health weight. Orc Blood Fury (+10% AP/SP for 15 s every 2 min)
  is an ESTIMATE averaged to x1.0125 on attack power / spell power weights.
- shown: Human +1% crit is added to totals (no crit cap, so it does not change rankings).
- info: everything else (Stoneform, Shadowmeld, Skyborne haste, movement, professions, pets) is listed, not scored.

| Race | Faction | Blizzard id | Modeled | Shown |
|---|---|---|---|---|
| Human | Alliance | 1 | The Human Spirit | Ruthless |
| Dwarf | Alliance | 3 | Artisan's Precision | - |
| Night Elf | Alliance | 4 | - | - |
| Gnome | Alliance | 7 | - | - |
| High Order Skyborne | Alliance | 95 | - | - |
| Orc | Horde | 2 | Blood Fury | - |
| Undead | Horde | 5 | - | - |
| Tauren | Horde | 6 | Endurance | - |
| Troll | Horde | 8 | - | - |
| Windshaper Skyborne | Horde | 96 | - | - |

### 6.4 Armor and weapons
- Armor: Forever keeps the Classic armor rules: cloth (mage, priest, warlock), leather (druid, rogue),
  hunter/shaman leather then mail at level 40, warrior/paladin mail then plate at level 40; shields for warrior, paladin, shaman.
  Source: https://azeroth.wiki/forever/guides/armor-each-class-can-wear (cross-check: https://undying.app/guides/weapons-armor ).
- Weapons: METAMMO's table from the Forever client skill data, https://metammo.com/wow-forever/weapon-skills : the only change
  vs Classic is rogues can learn one-handed axes; druids list polearms. Blizzard's Mage & Shaman deep dive
  https://news.blizzard.com/en-us/article/24302097/world-of-warcraft-forever-class-deep-dives-mage-and-shaman : shaman
  two-handed axes and maces are baseline (no talent). Wowhead Enhancement guide
  https://www.wowhead.com/forever/guide/classes/shaman/enhancement/overview-pve-dps : shamans do not dual wield.
- Class-restricted items (item.c) and faction-restricted items (item.f, or every source locked to the other faction) are filtered.
- One documented exclusion: 17142 Shard of the Defiler (in the WoWSims db with no source; never obtainable).

### 6.5 Stat weights: simulated vs fallback
WoWSims Forever commit used: 6726d837a98660485be43d50876b278724174d9f (Dec 15, 2026, 09:59 PST).
Caps: WoWSims ui/specs/*/spec.ts statCaps and softCapBreakpoints (post-cap EP per % divided by 10 to get EP per rating).

- sim: weights from makePresetEpWeights in that spec's presets.ts (or feral_ep.ts / feralbear/ep.ts). Hybrid feral = 0.5 Cat + 0.5 Bear.
- preset: priest healer presets (WoWSims ships them, but they are not tied to a sim run of a healing rotation).
- fallback: WoWSims has no sim for the spec. The site shows "Fallback weights, not simulated" plus a banner and the derivation.
  - F1 (Mage x3, Warlock x3): median of the Balance, Elemental and Shadow sim weights: Int 0.23, Spirit 0.02, Spell Penetration 2.15,
    Hit 1.18, Crit 0.72, Haste 1, MP5 0.04, Spell Damage 1; main school damage = 1 (Demonology: Shadow 0.5 + Fire 0.5).
    Hit caps from Wowhead stat-priority guides: Fire/Arcane 17%, Frost 12%, Affliction 12%, Demonology 17%, Destruction 12%.
  - F2 (Holy Paladin, Resto Shaman, Resto Druid): Healing Power = 1, then the averaged WoWSims priest-healer magnitudes
    [0.4475, 0.4275, 0.3075, 0.2625, 0.2] in the order Wowhead gives (Holy Pal: Int > Crit > Spirit > MP5;
    Resto Shaman: Crit > Haste > Int > Spirit > MP5; Resto Druid: Spirit > Crit > Haste > MP5 > Int).
  - F3 (Protection Paladin): WoWSims warrior protection "Balanced", with Spell Damage / Holy Damage = (Stamina + Strength)/2 = 0.89
    and Hit = Strength 0.63; caps 8% hit and 6.5% expertise (Wowhead Prot Paladin stat priority).
  - Wowhead stat-priority pages used: /forever/guide/classes/{mage/arcane,mage/fire,mage/frost,warlock/affliction,warlock/demonology,
    warlock/destruction}/stat-priority-pve-dps, {paladin/holy,shaman/restoration,druid/restoration}/stat-priority-pve-healer,
    paladin/protection/stat-priority-pve-tank (all under https://www.wowhead.com ).

| Class | Spec | Source | Weight sets |
|---|---|---|---|
| Warrior | Arms | sim | Pre-BiS - Arms |
| Warrior | Fury | sim | Pre-BiS - Fury; Pre-BiS - Fury 2H |
| Warrior | Protection | sim | Pre-BiS - Balanced; Pre-BiS - Offensive |
| Paladin | Holy | fallback | Fallback (healer) |
| Paladin | Protection | fallback | Fallback (tank) |
| Paladin | Retribution | sim | Unsealed Wrath; Holy Shock |
| Hunter | Beast Mastery | sim | Weave; Turret; Melee |
| Hunter | Marksmanship | sim | Turret; Weave; Melee |
| Hunter | Survival | sim | Melee; Weave; Turret |
| Rogue | Assassination | sim | Assassination |
| Rogue | Combat | sim | Combat Sinister; Combat Daggers |
| Rogue | Subtlety | sim | Subtlety |
| Priest | Discipline | preset | Disc Single-Target; Disc Raid Healing |
| Priest | Holy | preset, sim | Holy Single-Target; Holy Raid Healing; Smite (damage) |
| Priest | Shadow | sim | Shadow |
| Shaman | Elemental | sim | Default |
| Shaman | Enhancement | sim | Pre-BiS |
| Shaman | Restoration | fallback | Fallback (healer) |
| Mage | Arcane | fallback | Fallback (caster) |
| Mage | Fire | fallback | Fallback (caster) |
| Mage | Frost | fallback | Fallback (caster) |
| Warlock | Affliction | fallback | Fallback (caster) |
| Warlock | Demonology | fallback | Fallback (caster) |
| Warlock | Destruction | fallback | Fallback (caster) |
| Druid | Balance | sim | Pre-BiS |
| Druid | Feral | sim | Cat (damage); Bear (tank); Hybrid (cat + bear) |
| Druid | Restoration | fallback | Fallback (healer) |

### 6.6 Known gaps
Talents are not read; enchants and random-suffix items are skipped; only auto-generated set bonuses are valued; the hunter
spec-to-preset mapping (BM = Weave, MM = Turret, SV = Melee) is our choice; Feral Combat Skill and per-school hit pseudo stats
are ignored; all WoWSims weights are tuned for level 60; fallback weights are rough; Orc Blood Fury is an estimate.
