# GearForge

Free WoW Forever gear upgrade finder. Live at https://winecoolermike.github.io/gearforge/ (sample-character mode until live lookup is switched on).

- site/ — the static site (open with any static server). js/engine.js = scoring, js/app.js = UI, data/ = extracted WoWSims data + sample character.
- worker/ — Cloudflare Worker proxy for Blizzard OAuth (see worker/README.md). Not deployed.
- tools/extract_wowsims.py — rebuilds site/data from research/ (WoWSims Forever files). tools/make_mock.py — sample character. tools/build_specs.py — builds site/data/specs.json (every class/spec, sim vs fallback weights, caps) and site/data/races.json (races, factions, racials). tools/test_engine.mjs — runs every spec x weight set x race at levels 20 and 60 with node.
- research/ — raw downloads from github.com/wowsims/forever (MIT), not in the repo.
- RESEARCH.md, BUILD_PLAN.md — findings and plan. screenshots-mobile/ — 390px screenshots.

Run locally:
    cd site && python3 -m http.server 8765   # then open http://127.0.0.1:8765/?sample

Published with GitHub Pages via .github/workflows/pages.yml, which deploys the site/ folder on every push to main.
See LICENSE and NOTICE.md for licence and credits.
