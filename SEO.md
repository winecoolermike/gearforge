# GearForge SEO pass (Dec 16, 2026)

Live site: https://winecoolermike.github.io/gearforge/
Target future domain: **MyNextUpgrade.com** (not bought). The canonical, Open Graph URLs, sitemap and structured data stay on the github.io URL for now. Each file has a comment saying where to switch them later. The domain name stays free of "WoW" and other trademarks. Game names appear only in page text, as a fan site, and the footer still says GearForge is not affiliated with Blizzard.

## 1. Audit: before and after

| Item | Before | After |
|---|---|---|
| `<title>` | `GearForge · WoW Forever gear upgrades` (37 chars) | `WoW Forever Upgrades: Upgrade Finder & BiS List \| GearForge` (59 chars). With `?race=`, `?class=` or `?spec=` in the URL, or after the visitor changes class or spec, JS changes it to e.g. `Elemental Shaman BiS & Upgrades – WoW Forever \| GearForge` |
| Meta description | `Free WoW Forever gear upgrade finder: look up your character, see what to get next and why.` (91 chars) | `Free WoW Forever upgrade finder and BiS list for all 9 classes and 27 specs. See your next gear upgrades, biggest gain first, each with a plain reason.` (151 chars). It also changes per spec. |
| H1 | **None.** The brand was a `div` and the tagline was a `p` | One H1: `WoW Forever upgrade finder & BiS list`. It replaces the tagline and uses the same styling, so the look doesn't change. |
| H2 structure | Pick a character / Look up your character / What to get, biggest gain first / Slot by slot / What you wear / How the score works | Same, plus `Slot by slot BiS list`, a new `About this WoW Forever upgrade finder` H2, and H3s for the six FAQ questions |
| Meta robots | none | `index, follow, max-image-preview:large` |
| Canonical | **none** | `https://winecoolermike.github.io/gearforge/`. Query-string views point to the home page, so they don't count as duplicates. |
| Open Graph | **none** | og:type, site_name, locale, url, title, description, image (1200x630), image:width/height/alt |
| Twitter | **none** | summary_large_image card with title, description, image and alt |
| robots.txt | **404** | `site/robots.txt`: allow all, plus the Sitemap line. Note: for a GitHub *project* site, crawlers read robots.txt only at the host root (`winecoolermike.github.io/robots.txt`, which is 404 today). The file under /gearforge/ still returns 200 and helps once the site moves to its own domain. |
| sitemap.xml | **404** | `site/sitemap.xml` listing the home URL |
| Structured data | **none** | JSON-LD @graph with WebSite, WebApplication (free offer) and FAQPage. The FAQ text matches the visible FAQ word for word. |
| Favicon | 404 | `img/icon-64.png`, the same hammer tile as the header |
| Visible text for search | Only the tool UI and "How the score works" | Short intro under the H1, plus an About/FAQ block of about 300 words |
| Lang / viewport | `lang="en"`, mobile viewport | unchanged |

## 2. Phrase research (free signals only)

**No exact search volumes.** Real volume numbers need paid tools or Google Search Console / Keyword Planner, and the rules don't allow sign-ups. I ranked phrases by signal strength instead:
- **Autocomplete:** whether Google suggests the phrase, and how high it appears in the suggestion list. A higher spot usually means more searches.
- **Modifiers:** how many related suggestions branch off it, such as class, spec, "by level" or "list".
- **Competitors:** whether the four competitor sites put it in their titles or H1s.

Google Trends returned HTTP 429 (rate limited). Google results pages came back as a JavaScript-only page, and Bing returned unrelated results, so I couldn't collect "related searches" reliably. Raw autocomplete output is saved in /workspace/gearforge-seo/autocomplete*.json.

Competitor titles and H1s:
- NoHitJerome: "WoW Forever upgrade finder: your next gear upgrades by character, …", H1 "Upgrade Finder"
- ForeverUpgrades: "Forever Upgrades: WoW Forever Gear Upgrade Finder & DPS Sim"; tool page "WoW Forever Gear Upgrade Finder: Best Upgrade for Every Slot"
- ForeverBiS: "WoW Forever BiS Lists for Every Class and Spec · Forever BiS"; spec pages like "Elemental Shaman BiS List (Alliance) · WoW Forever" at /shaman/elemental/alliance/
- ForeverDB: "What to upgrade next in WoW Forever: your next five upgrades"

| Rank | Phrase | Signals |
|---|---|---|
| 1 | WoW Forever BiS list / WoW Forever BiS | Suggested first for "wow forever bis"; the list branches into addon, by level, and every class (rogue, hunter, warrior, warlock, paladin, mage, druid). ForeverBiS targets it in its title and H1. |
| 2 | WoW Forever upgrades | The phrase itself is suggested. The list also has "upgrades gear", "upgrades finder", "upgrades addon" and "upgrade calculator". "gear upgrades" appears too. |
| 3 | WoW Forever pre-raid BiS (also "pre bis") | Suggested, and branches into a list plus about 9 classes and specs (warlock, hunter, priest, resto druid, prot paladin, rogue, feral druid, resto shaman). "wow forever pre bis list" is also suggested. |
| 4 | WoW Forever <class> BiS (warrior, mage, hunter, rogue, paladin, priest, shaman, warlock, druid) | All 9 classes are suggested. Each branches into list, gear, lvl 20, lvl 30, by level, enchants and pre raid. |
| 5 | WoW Forever <spec> <class> BiS (e.g. elemental shaman BiS) | Every spec I checked is suggested: elemental, enhancement and restoration shaman, arms, fury and protection warrior, holy, retribution and protection paladin, shadow and holy priest, beast mastery hunter, combat rogue, fire and frost mage, affliction warlock, balance, feral and restoration druid. These are longer-tail phrases with less competition. |
| 6 | WoW Forever BiS by level / best gear by level | "bis by level" is suggested with class variants. "best gear by level" and "best gear at each level" also appear. This fits GearForge's level 1–60 rankings. |
| 7 | WoW Forever upgrade finder | Suggested for both "wow forever upgrades" and "wow forever upgrade". All four competitors use "upgrade finder" or "upgrades" wording in their titles. |
| 8 | WoW Forever gear planner / gear guide / gear progression | Suggested. Secondary phrases for later guide pages. |
| 9 | WoW Forever <spec> stat priority / stat weights | Suggested ("elemental shaman stat priority", "wow forever stat weights"). Useful for later content. |

Where the phrases are used:
- **Title:** upgrades, upgrade finder, BiS list
- **H1:** upgrade finder, BiS list
- **Meta description:** upgrade finder, BiS list, 9 classes, 27 specs
- **Intro and FAQ:** classes, specs, leveling BiS by level, pre-raid BiS, and spec examples (Elemental Shaman, Fury Warrior, Holy Priest)
- **Dynamic titles:** spec + class + "BiS & Upgrades"

**Brand suffix: GearForge, not MyNextUpgrade.** The site's visible brand is GearForge, and MyNextUpgrade.com isn't bought or connected. A suffix nobody recognizes would confuse visitors and wouldn't match what they see on the page. Once the domain is live and Jeff decides on the public name, the suffix can change to MyNextUpgrade. It's a one-line edit in the title, the OG/Twitter titles and the JS title builder.

The plan's suggested title, "…BiS List for Every Class | MyNextUpgrade", is 79 characters and would be cut off in results. The chosen title keeps the same phrases in 59.

## 3. Changes made

- `site/index.html`
  - New title and meta description, plus meta robots, canonical and favicon.
  - Full Open Graph and Twitter tags.
  - JSON-LD with WebSite, WebApplication and FAQPage.
  - An HTML comment marks where to switch URLs to MyNextUpgrade.com.
  - The tagline became the single H1, styled the same, with a short intro paragraph under it.
  - "Slot by slot" became "Slot by slot BiS list".
  - New About/FAQ card with 6 questions.
- `site/css/style.css`: styles for the H1, the intro and the FAQ. Only additions.
- `site/js/app.js`: sets the title, description and OG/Twitter title and description for the current spec. This happens when the URL has race, class or spec, or after the visitor changes class or spec. The home page keeps the static title. **No scoring logic changed.**
- New files: `site/robots.txt`, `site/sitemap.xml`, `site/img/og-image.png` (original design in navy and neon, no Blizzard art) and `site/img/icon-64.png`.
- Left out the meta keywords tag. Google has ignored it for years.
- **Per-class landing pages (/shaman/ etc.): not added in this pass.**
  - The competitive plan puts per-spec static pages later (item 4.5).
  - Another process is planning UX changes to the same page, so copies of index.html would go stale.
  - Thin copies would be near-duplicates.
  - Doing it well means pages with their own static BiS tables per spec, which is a separate task.

## 4. Next steps that need Jeff
1. Decide whether to buy MyNextUpgrade.com (a purchase, so it needs his OK). After that, switch the canonical, OG URLs, sitemap and JSON-LD, and pick the brand suffix.
2. Google Search Console is free but needs Jeff to sign in with a Google account and verify the site. Then submit the sitemap. Bing Webmaster Tools can import from Search Console.
3. Optional: approve per-spec static landing pages later, to target "WoW Forever <spec> BiS" and "pre-raid BiS".
