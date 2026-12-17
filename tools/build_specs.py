#!/usr/bin/env python3
"""Build site/data/specs.json and site/data/races.json for MyNextUpgrade.

* Simulated weights: copied exactly from WoWSims Forever (MIT) presets.ts / feral_ep.ts / ep.ts.
* Hit and expertise caps: copied from each WoWSims spec.ts (statCaps + softCapBreakpoints).
* Fallback weights (specs WoWSims has no weights for): derived here by the documented rules in
  FALLBACK RULES below, from WoWSims numbers plus Wowhead WoW Forever stat-priority guides.
  Every fallback is tagged source="fallback" and the site shows "Fallback weights, not simulated".
Inputs: research/presets/*.ts, research/specs/*.ts, research/mechanics.ts, research/commit.txt
"""
import json, re, os, statistics
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
R = os.path.join(ROOT, 'research'); OUT = os.path.join(ROOT, 'site', 'data')
MECH = {k: float(v) for k, v in re.findall(r'export const (\w+) = ([\d.]+);', open(os.path.join(R, 'mechanics.ts')).read())}
HIT = MECH['HIT_RATING_PER_HIT_PERCENT']; EXP = MECH['EXPERTISE_RATING_PER_EXPERTISE_PERCENT']
PSEUDO = {'MainHandDps': 'MainHandDps', 'OffHandDps': 'OffHandDps', 'RangedDps': 'RangedDps'}
COMMIT = open(os.path.join(R, 'commit.txt')).read().split()[0]

def num(expr):
    expr = re.sub(r'Mechanics\.(\w+)', lambda m: str(MECH[m.group(1)]), expr.strip())
    if not re.fullmatch(r'[-\d.\s*/+()]+', expr): return None
    return round(eval(expr), 6)

def balanced(src, i):
    depth = 1; j = i
    while depth and j < len(src):
        depth += {'(': 1, ')': -1}.get(src[j], 0); j += 1
    return src[i:j - 1]

def parse_map(block):
    stats = {s: num(v) for s, v in re.findall(r'\[Stat\.Stat(\w+)\]:\s*([^,\n]+)', block)}
    pseudo = {}
    for s, v in re.findall(r'\[PseudoStat\.PseudoStat(\w+)\]:\s*([^,\n]+)', block):
        if s in PSEUDO: pseudo[PSEUDO[s]] = num(v)
    return {k: v for k, v in stats.items() if v is not None}, {k: v for k, v in pseudo.items() if v is not None}

def comment_above(src, pos):
    lines = src[:pos].rstrip().split('\n')
    out = []
    for l in reversed(lines[:-1] if lines and not lines[-1].strip().startswith('//') else lines):
        if l.strip().startswith('//'): out.insert(0, l.strip()[2:].strip())
        elif out or l.strip(): break
    return ' '.join(out)

def presets(fname):
    src = open(os.path.join(R, 'presets', fname)).read(); res = {}
    for m in re.finditer(r"export const (\w+) = PresetUtils\.makePresetEpWeights\(\s*'([^']+)',\s*Stats\.fromMap\(", src):
        st, ps = parse_map(balanced(src, m.end()))
        res[m.group(2)] = {'name': m.group(2), 'file': 'ui/specs/' + fname[:-3].replace('_', '/', 1) + '/presets.ts', 'line': src[:m.start()].count('\n') + 1,
                           'comment': comment_above(src, m.start()), 'stats': st, 'pseudo': ps}
    return res

def const_maps(fname, path):
    src = open(os.path.join(R, 'presets', fname)).read(); res = {}
    for m in re.finditer(r"(?:export )?const (\w+) = Stats\.fromMap\(", src):
        st, ps = parse_map(balanced(src, m.end()))
        res[m.group(1)] = {'file': path, 'line': src[:m.start()].count('\n') + 1, 'comment': comment_above(src, m.start()), 'stats': st, 'pseudo': ps}
    return res

def caps(fname):
    """Hit / expertise caps from spec.ts -> {stat: {'breaks':[rating..], 'post':[EP per rating after each break]}}"""
    src = open(os.path.join(R, 'specs', fname)).read(); out = {}
    def key(p):
        if 'HitPercent' in p: return 'HitRating', HIT
        if p == 'ExpertisePercent': return 'ExpertiseRating', EXP
        return None, None
    for p, v in re.findall(r'withPseudoStat\(PseudoStat\.PseudoStat(\w+), ([\d.]+)\)', src):
        k, per = key(p)
        if k and k not in out: out[k] = {'breaks': [float(v) * per], 'post': [0.0], 'pct': [float(v)], 'kind': p}
    for m in re.finditer(r'StatCap\.fromPseudoStat\(PseudoStat\.PseudoStat(\w+), \{(.*?)\}\)', src, re.S):
        k, per = key(m.group(1))
        if not k: continue
        b = [float(x) for x in re.findall(r'[\d.]+', re.search(r'breakpoints: \[([^\]]*)\]', m.group(2)).group(1))]
        pe = re.search(r'postCapEPs: \[([^\]]*)\]', m.group(2)).group(1)
        post = [num(x) / per for x in pe.split(',') if x.strip()]  # postCapEPs are EP per percent -> per rating
        out[k] = {'breaks': [x * per for x in b], 'post': post, 'pct': b, 'kind': m.group(1), 'soft': True}
    return out

P = {f[:-3]: presets(f) for f in os.listdir(os.path.join(R, 'presets')) if f.endswith('.ts') and not f.endswith('_ep.ts')}
FERAL = const_maps('druid_feral_ep.ts', 'ui/specs/druid/feral_ep.ts')
BEAR = const_maps('druid_feralbear_ep.ts', 'ui/specs/druid/feralbear/ep.ts')
def scale_add(a, b, fa=0.5, fb=0.5):
    st = {k: round(a['stats'].get(k, 0) * fa + b['stats'].get(k, 0) * fb, 6) for k in set(a['stats']) | set(b['stats'])}
    ps = {k: round(a['pseudo'].get(k, 0) * fa + b['pseudo'].get(k, 0) * fb, 6) for k in set(a['pseudo']) | set(b['pseudo'])}
    return st, ps

def sim(cs, name, label=None):
    p = P[cs.replace('/', '_')][name]
    return {'id': cs + ':' + name, 'name': label or name, 'source': 'sim', **{k: p[k] for k in ('file', 'line', 'comment', 'stats', 'pseudo')}, 'caps': caps(cs.replace('/', '_') + '.ts')}

ws = {}
# ---- simulated / WoWSims preset weights ----
ws['warrior/arms'] = [sim('warrior/dps', 'Pre-BiS - Arms')]
ws['warrior/fury'] = [sim('warrior/dps', 'Pre-BiS - Fury'), sim('warrior/dps', 'Pre-BiS - Fury 2H')]
ws['warrior/protection'] = [sim('warrior/protection', 'Pre-BiS - Balanced'), sim('warrior/protection', 'Pre-BiS - Offensive')]
ws['paladin/retribution'] = [sim('paladin/retribution', 'Unsealed Wrath'), sim('paladin/retribution', 'Holy Shock')]
ws['hunter/beastmastery'] = [sim('hunter/dps', 'Weave'), sim('hunter/dps', 'Turret'), sim('hunter/dps', 'Melee')]
ws['hunter/marksmanship'] = [sim('hunter/dps', 'Turret'), sim('hunter/dps', 'Weave'), sim('hunter/dps', 'Melee')]
ws['hunter/survival'] = [sim('hunter/dps', 'Melee'), sim('hunter/dps', 'Weave'), sim('hunter/dps', 'Turret')]
ws['rogue/assassination'] = [sim('rogue/dps', 'Assassination')]
ws['rogue/combat'] = [sim('rogue/dps', 'Combat Sinister'), sim('rogue/dps', 'Combat Daggers')]
ws['rogue/subtlety'] = [sim('rogue/dps', 'Subtlety')]
ws['priest/discipline'] = [sim('priest/healer', 'Disc Single-Target'), sim('priest/healer', 'Disc Raid Healing')]
ws['priest/holy'] = [sim('priest/healer', 'Holy Single-Target'), sim('priest/healer', 'Holy Raid Healing'), sim('priest/dps', 'Smite', 'Smite (damage)')]
ws['priest/shadow'] = [sim('priest/dps', 'Shadow')]
ws['shaman/elemental'] = [sim('shaman/elemental', 'Default')]
ws['shaman/enhancement'] = [sim('shaman/enhancement', 'Pre-BiS')]
ws['druid/balance'] = [sim('druid/balance', 'Pre-BiS')]
cat, hb, bear = FERAL['CatEp'], FERAL['HybridBearEp'], BEAR['BearEp']
hst, hps = scale_add(cat, hb)
ws['druid/feral'] = [
    {'id': 'druid/feralcat:Cat', 'name': 'Cat (damage)', 'source': 'sim', 'file': cat['file'], 'line': cat['line'], 'comment': cat['comment'], 'stats': cat['stats'], 'pseudo': cat['pseudo'], 'caps': caps('druid_feralcat.ts')},
    {'id': 'druid/feralbear:Bear', 'name': 'Bear (tank)', 'source': 'sim', 'file': bear['file'], 'line': bear['line'], 'comment': bear['comment'], 'stats': bear['stats'], 'pseudo': bear['pseudo'], 'caps': caps('druid_feralbear.ts')},
    {'id': 'druid/feral:Hybrid', 'name': 'Hybrid (cat + bear)', 'source': 'sim', 'file': cat['file'], 'line': hb['line'], 'comment': 'HybridEp = CatEp x 0.5 + HybridBearEp x 0.5 (as defined in feral_ep.ts).', 'stats': hst, 'pseudo': hps, 'caps': caps('druid_feralcat.ts')}]
for k in ws:  # priest healer presets are WoWSims presets but not described as sim-measured
    for w in ws[k]:
        if w['id'].startswith('priest/healer'): w['source'] = 'preset'

# ---- FALLBACK RULES ----
# F1 caster DPS (mage x3, warlock x3): for each stat, the median of WoWSims' simulated caster presets
#    (Balance Pre-BiS, Elemental Default, Shadow priest) over the presets that list the stat; Spell Damage = 1.
#    School damage: the spec's main school(s) from Wowhead's WoW Forever stat guides get weight 1 (split if two).
#    Hit cap: from Wowhead's stat guides (gear hit to reach the cap).
casters = [P['druid_balance']['Pre-BiS'], P['shaman_elemental']['Default'], P['priest_dps']['Shadow']]
cst = {}
for s in ['Intellect', 'Spirit', 'SpellPiercing', 'HitRating', 'CritRating', 'HasteRating', 'MP5']:
    vals = [c['stats'][s] for c in casters if s in c['stats']]
    if vals: cst[s] = round(statistics.median(vals), 4)
cst['SpellDamage'] = 1.0
WH = 'https://www.wowhead.com/forever/guide/classes/'
def caster_fb(schools, hitpct, guide, note):
    st = dict(cst); st.update(schools)
    return {'id': 'fallback:' + guide, 'name': 'Fallback (caster)', 'source': 'fallback', 'stats': st, 'pseudo': {},
            'caps': {'HitRating': {'breaks': [hitpct * HIT], 'post': [0.0], 'pct': [hitpct], 'kind': 'SpellHitPercent'}},
            'derivation': 'Rule F1: median of WoWSims simulated caster weights (Balance, Elemental, Shadow) for each stat; main school per Wowhead; hit cap ' + str(hitpct) + '% per Wowhead. ' + note,
            'refs': [WH + guide, 'https://github.com/wowsims/forever/blob/' + COMMIT + '/ui/specs/druid/balance/presets.ts', 'https://github.com/wowsims/forever/blob/' + COMMIT + '/ui/specs/shaman/elemental/presets.ts', 'https://github.com/wowsims/forever/blob/' + COMMIT + '/ui/specs/priest/dps/presets.ts']}
ws['mage/arcane'] = [caster_fb({'ArcaneDamage': 1.0}, 17, 'mage/arcane/stat-priority-pve-dps', 'Wowhead: hit to 17% > spell damage > crit > haste.')]
ws['mage/fire'] = [caster_fb({'FireDamage': 1.0}, 17, 'mage/fire/stat-priority-pve-dps', 'Wowhead: hit to 17% > spell damage (incl. fire) > crit > haste.')]
ws['mage/frost'] = [caster_fb({'FrostDamage': 1.0}, 12, 'mage/frost/stat-priority-pve-dps', 'Wowhead: hit to 11-12% from gear (talents give 5-6%) > crit > spell damage. Using 12%.')]
ws['warlock/affliction'] = [caster_fb({'ShadowDamage': 1.0}, 12, 'warlock/affliction/stat-priority-pve-dps', 'Wowhead: spell/shadow damage > crit > hit to 12% from gear with 5/5 Suppression.')]
ws['warlock/demonology'] = [caster_fb({'ShadowDamage': 0.5, 'FireDamage': 0.5}, 17, 'warlock/demonology/stat-priority-pve-dps', 'Wowhead: spell power plus matching fire OR shadow damage, so each school gets 0.5; hit to 17%.')]
ws['warlock/destruction'] = [caster_fb({'FireDamage': 1.0}, 12, 'warlock/destruction/stat-priority-pve-dps', 'Wowhead: spell/fire damage > hit to 12% > crit.')]
# F2 healers (holy paladin, resto shaman, resto druid): Healing Power = 1 (WoWSims' healer reference stat).
#    The other stats take the magnitudes of the average of WoWSims' four Priest healer presets, sorted high to low,
#    assigned in the order Wowhead's WoW Forever stat guide ranks them for that spec. No hit cap (healers need no hit).
ph = [P['priest_healer'][n]['stats'] for n in P['priest_healer']]
avg = {s: round(sum(p.get(s, 0) for p in ph) / len(ph), 4) for s in ['CritRating', 'HasteRating', 'Intellect', 'Spirit', 'MP5']}
mags = sorted(avg.values(), reverse=True)
def healer_fb(order, guide, note):
    st = {'HealingPower': 1.0}
    for s, v in zip(order, mags): st[s] = v
    return {'id': 'fallback:' + guide, 'name': 'Fallback (healer)', 'source': 'fallback', 'stats': st, 'pseudo': {}, 'caps': {},
            'derivation': 'Rule F2: Healing Power = 1; other stats use the average WoWSims Priest healer preset magnitudes ' + str(mags) + ' re-ordered by Wowhead\'s priority (' + ' > '.join(order) + '). ' + note,
            'refs': [WH + guide, 'https://github.com/wowsims/forever/blob/' + COMMIT + '/ui/specs/priest/healer/presets.ts']}
ws['paladin/holy'] = [healer_fb(['Intellect', 'CritRating', 'Spirit', 'MP5', 'HasteRating'], 'paladin/holy/stat-priority-pve-healer', 'Wowhead: healing power > intellect > crit > spirit/MP5; haste not ranked, so last.')]
ws['shaman/restoration'] = [healer_fb(['CritRating', 'HasteRating', 'Intellect', 'Spirit', 'MP5'], 'shaman/restoration/stat-priority-pve-healer', 'Wowhead: healing > crit > haste > intellect > spirit > MP5.')]
ws['druid/restoration'] = [healer_fb(['Spirit', 'CritRating', 'HasteRating', 'MP5', 'Intellect'], 'druid/restoration/stat-priority-pve-healer', 'Wowhead ranks Spirit above healing; we keep Healing Power at 1 as the reference and give Spirit the top remaining value.')]
# F3 protection paladin: WoWSims simulated Warrior Protection "Pre-BiS - Balanced" weights and caps (8% hit, 6.5% expertise).
#    Spell Damage and Holy Damage = midpoint of Stamina and Strength weights (Wowhead: Stamina > Spell Power > Hit > ...).
#    Hit below the cap = the Strength weight (the warrior number was measured at the cap, so it is unusable here).
wp = sim('warrior/protection', 'Pre-BiS - Balanced')
pst = dict(wp['stats']); mid = round((pst['Stamina'] + pst['Strength']) / 2, 4)
pst['SpellDamage'] = mid; pst['HolyDamage'] = mid; pst['HitRating'] = pst['Strength']
ws['paladin/protection'] = [{'id': 'fallback:paladin/protection', 'name': 'Fallback (tank)', 'source': 'fallback', 'stats': pst, 'pseudo': wp['pseudo'], 'caps': wp['caps'],
    'derivation': 'Rule F3: WoWSims simulated Warrior Protection Balanced weights; Spell/Holy Damage = midpoint of Stamina and Strength (' + str(mid) + '); hit below 8% = Strength weight. Order per Wowhead: Stamina > Spell Power > Hit > Defense > Armor > Expertise.',
    'refs': [WH + 'paladin/protection/stat-priority-pve-tank', 'https://github.com/wowsims/forever/blob/' + COMMIT + '/ui/specs/warrior/protection/presets.ts']}]

CLASSES = [(1, 'Warrior', [('arms', 'Arms', 'dps'), ('fury', 'Fury', 'dps'), ('protection', 'Protection', 'tank')]),
           (2, 'Paladin', [('holy', 'Holy', 'healer'), ('protection', 'Protection', 'tank'), ('retribution', 'Retribution', 'dps')]),
           (3, 'Hunter', [('beastmastery', 'Beast Mastery', 'dps'), ('marksmanship', 'Marksmanship', 'dps'), ('survival', 'Survival', 'dps')]),
           (4, 'Rogue', [('assassination', 'Assassination', 'dps'), ('combat', 'Combat', 'dps'), ('subtlety', 'Subtlety', 'dps')]),
           (5, 'Priest', [('discipline', 'Discipline', 'healer'), ('holy', 'Holy', 'healer'), ('shadow', 'Shadow', 'dps')]),
           (7, 'Shaman', [('elemental', 'Elemental', 'dps'), ('enhancement', 'Enhancement', 'dps'), ('restoration', 'Restoration', 'healer')]),
           (8, 'Mage', [('arcane', 'Arcane', 'dps'), ('fire', 'Fire', 'dps'), ('frost', 'Frost', 'dps')]),
           (9, 'Warlock', [('affliction', 'Affliction', 'dps'), ('demonology', 'Demonology', 'dps'), ('destruction', 'Destruction', 'dps')]),
           (11, 'Druid', [('balance', 'Balance', 'dps'), ('feral', 'Feral', 'dps/tank'), ('restoration', 'Restoration', 'healer')])]
specs = {'commit': COMMIT, 'classes': []}
for cid, cname, sl in CLASSES:
    c = {'id': cid, 'name': cname, 'specs': []}
    for key, name, role in sl:
        k = cname.lower() + '/' + key
        c['specs'].append({'key': k, 'name': name, 'role': role, 'weightSets': ws[k]})
    specs['classes'].append(c)
json.dump(specs, open(os.path.join(OUT, 'specs.json'), 'w'), indent=1)

# ---- races (Blizzard race/class tables; racials from WoWSims sim/core/racials.go and Wowhead's Forever racials guide) ----
BLZ = 'https://news.blizzard.com/en-us/article/24304075/create-the-hero-you-want-to-be-in-world-of-warcraft-forever'
RAC = 'https://www.wowhead.com/forever/guide/new-race-class-combinations'
SIMR = 'https://github.com/wowsims/forever/blob/' + COMMIT + '/sim/core/racials.go'
I = lambda n, t: {'name': n, 'text': t, 'scoring': 'info'}
races = [
 {'key': 'human', 'name': 'Human', 'blizzardId': 1, 'faction': 1, 'classes': [3, 8, 2, 5, 4, 9, 1],
  'racials': [{'name': 'The Human Spirit', 'text': 'Spirit increased by 10%.', 'scoring': 'modeled', 'how': 'Spirit on items counts 10% more.'},
              {'name': 'Ruthless', 'text': 'Spell and ability critical chance +1%.', 'scoring': 'shown', 'how': 'Added to your totals; it is the same with every item, so rankings do not change.'},
              I('Will to Survive', 'Removes stun effects. 3 min CD.'), I('Perception', 'Detect stealthed enemies for 20 sec.')],
  'effects': {'statMult': {'Spirit': 1.1}, 'base': {'CritRating': MECH['CRIT_RATING_PER_CRIT_PERCENT']}}},
 {'key': 'dwarf', 'name': 'Dwarf', 'blizzardId': 3, 'faction': 1, 'classes': [3, 2, 5, 4, 7, 1],
  'racials': [{'name': "Artisan's Precision", 'text': 'Hit chance with spells and attacks +1%.', 'scoring': 'modeled', 'how': 'Counts as 1% hit toward your cap, so you need 1% less hit from gear.'},
              I('Big Game Hunter', 'Damage vs Beasts +5%.'), I('Stoneform', 'Removes bleeds, poisons, diseases; -10% physical damage taken for 8 sec.'), I('Find Treasure', 'Track treasure.')],
  'effects': {'base': {'HitRating': HIT}}},
 {'key': 'nightelf', 'name': 'Night Elf', 'blizzardId': 4, 'faction': 1, 'classes': [11, 3, 5, 4, 1],
  'racials': [I('Quickness', 'Dodge +1%, movement speed +2% (same with every item, so no ranking change).'), I("Elune's Light", 'Critical chance +10% for 15 sec.'), I('Shadowmeld', 'Slip into the shadows.'), I('Wisp Spirit', 'Faster as a wisp when dead.')], 'effects': {}},
 {'key': 'gnome', 'name': 'Gnome', 'blizzardId': 7, 'faction': 1, 'classes': [8, 5, 4, 9, 1],
  'racials': [I('Expansive Mind', 'Max mana +5% (priest, mage, warlock) or max rage/energy +5%. MyNextUpgrade weights do not value mana directly, so not scored.'), I('Eureka!', 'Reduced cost and +10% damage for 8 sec.'), I('Escape Artist', 'Escape roots and snares.'), I('Engineering Specialization', 'More reliable engineering devices.')], 'effects': {}},
 {'key': 'highorder', 'name': 'High Order Skyborne', 'blizzardId': 95, 'faction': 1, 'classes': [11, 3, 8, 4, 1],
  'racials': [I('Wind Blessed', 'Melee, ranged and casting haste +2% (same with every item, so no ranking change).'), I('Elemental Insight', 'Damage vs Elementals +5%.'), I('Read Leyline', 'Health and mana regeneration +50% for 15 sec (100% when Attuned).'), I('Walk on Air', 'Glide for 10 sec.')], 'effects': {}},
 {'key': 'orc', 'name': 'Orc', 'blizzardId': 2, 'faction': 2, 'classes': [3, 8, 4, 7, 9, 1],
  'racials': [{'name': 'Blood Fury', 'text': 'Attack power and spell power +10% for 15 sec, 2 min CD.', 'scoring': 'modeled', 'how': 'Estimate: 15 s of every 120 s, so attack power, spell damage and healing power count about 1.25% more.'},
              I('Command', 'Pet damage +5%.'), I('Shatter Curse', 'Curse immunity, -5% magic damage taken for 8 sec.'), I('Hardiness', 'Stun duration -20%.')],
  'effects': {'statMult': {k: 1.0125 for k in ['AttackPower', 'RangedAttackPower', 'SpellDamage', 'ArcaneDamage', 'FireDamage', 'FrostDamage', 'HolyDamage', 'NatureDamage', 'ShadowDamage', 'HealingPower']}}},
 {'key': 'undead', 'name': 'Undead', 'blizzardId': 5, 'faction': 2, 'classes': [8, 2, 5, 4, 9, 1],
  'racials': [I('Touch of the Grave', 'Chance to drain health on hit.'), I('Will of the Forsaken', 'Removes charm, fear and sleep.'), I('Cannibalize', 'Regenerate from corpses.'), I('Underwater Breathing', 'Breath lasts 300% longer.')], 'effects': {}},
 {'key': 'tauren', 'name': 'Tauren', 'blizzardId': 6, 'faction': 2, 'classes': [11, 3, 7, 1],
  'racials': [{'name': 'Endurance', 'text': 'Total health +5%.', 'scoring': 'modeled', 'how': 'Stamina and health on items count 5% more (matters for tank weights).'},
              I('War Stomp', 'Stun up to 5 enemies for 2 sec.'), I('Plainsrunning', 'Movement speed builds while moving.'), I('Cultivation', 'Gather bonus herbs.')],
  'effects': {'statMult': {'Stamina': 1.05, 'Health': 1.05}}},
 {'key': 'troll', 'name': 'Troll', 'blizzardId': 8, 'faction': 2, 'classes': [3, 8, 5, 4, 7, 9, 1],
  'racials': [I('Berserking', 'Attack and casting speed +10% for 15 sec (same with every item, so no ranking change).'), I('Beast Slaying', 'Damage vs Beasts +5%.'), I('Regeneration', 'Health regeneration +20%, part continues in combat.')], 'effects': {}},
 {'key': 'windshaper', 'name': 'Windshaper Skyborne', 'blizzardId': 96, 'faction': 2, 'classes': [11, 3, 4, 7, 1],
  'racials': [I('Wind Blessed', 'Melee, ranged and casting haste +2% (same with every item, so no ranking change).'), I('Elemental Insight', 'Damage vs Elementals +5%.'), I('Skysight', 'Movement speed +15% (30% when Charged).'), I('Walk on Air', 'Glide for 10 sec.')], 'effects': {}},
]
json.dump({'sources': [BLZ, RAC, SIMR], 'races': races}, open(os.path.join(OUT, 'races.json'), 'w'), indent=1)
nsim = sum(1 for c in specs['classes'] for s in c['specs'] if s['weightSets'][0]['source'] != 'fallback')
print('specs', sum(len(c['specs']) for c in specs['classes']), 'with WoWSims weights', nsim, 'fallback', 27 - nsim)
for c in specs['classes']:
    for s in c['specs']:
        w = s['weightSets'][0]
        print(f"{s['key']:22} {w['source']:8} {w['name']:22} caps={ {k:(v['pct'],[round(x,3) for x in v['post']]) for k,v in w['caps'].items()} }")
print('caster fallback', cst); print('healer mags', avg)
