# GearForge — licence and credits

## GearForge code
The GearForge source code (site, worker, tools) is released under the MIT License (see LICENSE).

## Derived game data — WoWSims Forever (MIT)
The files in site/data/items.json, specs.json, races.json, sets.json and meta.json are derived from
WoWSims Forever: https://github.com/wowsims/forever (commit recorded in site/data/meta.json),
extracted by tools/extract_wowsims.py. They are used and redistributed under the MIT License:

    MIT License

    Copyright (c) 2022 wowsims team

    Permission is hereby granted, free of charge, to any person obtaining a copy
    of this software and associated documentation files (the "Software"), to deal
    in the Software without restriction, including without limitation the rights
    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
    copies of the Software, and to permit persons to whom the Software is
    furnished to do so, subject to the following conditions:

    The above copyright notice and this permission notice shall be included in all
    copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
    SOFTWARE.

Data used: assets/database/db.json, ui/specs/*/*/presets.ts, sim/common/forever/item_sets_auto_gen.go,
ui/sim/constants/mechanics.ts, ui/specs/*/*/spec.ts (caps), ui/specs/druid/*/ep.ts, sim/core/racials.go.
Fallback weights for specs WoWSims does not simulate are GearForge's own derivation (see RESEARCH.md section 6),
using stat order from Wowhead's WoW: Forever stat-priority guides; they are labelled "not simulated" on the site.

## Blizzard Entertainment
World of Warcraft, World of Warcraft: Forever and Blizzard Entertainment are trademarks or
registered trademarks of Blizzard Entertainment, Inc. Character, item and auction data (once live
lookups are enabled) come from the Blizzard Battle.net API. GearForge is a fan-made project and is
not affiliated with, endorsed or sponsored by Blizzard Entertainment.

## Wowhead
Item tooltips and icons are loaded from Wowhead's free tooltip script (https://www.wowhead.com/forever/tooltips).
Wowhead and its content are property of their respective owners.
