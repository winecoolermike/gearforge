#!/usr/bin/env python3
"""Extract GearForge data from a WoWSims Forever checkout/download (MIT licence).

Inputs (downloaded raw from https://github.com/wowsims/forever, commit recorded in research/commit.txt):
  research/db.json                  <- assets/database/db.json  (items, sources, zones, npcs, factions)
  research/presets/*.ts             <- ui/specs/<class>/<spec>/presets.ts  (EP / stat weights)
  research/item_sets_auto_gen.go    <- sim/common/forever/item_sets_auto_gen.go (parsed set bonuses)
  research/mechanics.ts             <- ui/sim/constants/mechanics.ts (rating conversions)
Outputs: site/data/items.json, sets.json, meta.json (weights: see tools/build_specs.py)
Nothing here is invented: every number is copied from those files. Fields we could not parse are left out
and flagged in the output (e.g. "valued": false on a set bonus).
"""
import json, re, os, glob, datetime
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
R = os.path.join(ROOT, 'research'); OUT = os.path.join(ROOT, 'site', 'data')
os.makedirs(OUT, exist_ok=True)

STAT_NAMES = ['Strength','Agility','Stamina','Intellect','HealingPower','SpellDamage','ArcaneDamage','FireDamage','FrostDamage','HolyDamage','NatureDamage','ShadowDamage','SpellPiercing','Spirit','AttackPower','RangedAttackPower','FeralAttackPower','HitRating','CritRating','HasteRating','ArmorPenetration','ExpertiseRating','DefenseRating','BlockRating','BlockValue','DodgeRating','ParryRating','Armor','BonusArmor','Health','Mana','MP5','ArcaneResistance','FireResistance','FrostResistance','NatureResistance','ShadowResistance','PhysicalDamage','ArmorNoMods','HP5']
PSEUDO = {'PseudoStatMainHandDps':'MainHandDps','PseudoStatOffHandDps':'OffHandDps','PseudoStatRangedDps':'RangedDps'}

mech = open(os.path.join(R,'mechanics.ts')).read()
MECH = {k:float(v) for k,v in re.findall(r'export const (\w+) = ([\d.]+);', mech)}

# ---------- weights ----------
SPEC_FILES = {
 'druid_balance':('druid','balance'),'druid_feralbear':('druid','feralbear'),'druid_feralcat':('druid','feralcat'),'druid_restoration':('druid','restoration'),
 'hunter_dps':('hunter','dps'),'mage_dps':('mage','dps'),'paladin_holy':('paladin','holy'),'paladin_protection':('paladin','protection'),
 'paladin_retribution':('paladin','retribution'),'priest_dps':('priest','dps'),'priest_healer':('priest','healer'),'rogue_dps':('rogue','dps'),
 'shaman_elemental':('shaman','elemental'),'shaman_enhancement':('shaman','enhancement'),'shaman_restoration':('shaman','restoration'),
 'warlock_dps':('warlock','dps'),'warrior_dps':('warrior','dps'),'warrior_protection':('warrior','protection')}

def num(expr):
    expr = expr.strip()
    expr = re.sub(r'Mechanics\.(\w+)', lambda m: str(MECH[m.group(1)]), expr)
    if not re.fullmatch(r'[-\d.\s*/+()]+', expr): return None
    return round(eval(expr), 4)

weights = {}
for f in sorted(glob.glob(os.path.join(R,'presets','*.ts'))):
    key = os.path.basename(f)[:-3]
    if key not in SPEC_FILES: continue
    cls, spec = SPEC_FILES[key]
    src = open(f).read()
    entry = {'class':cls,'spec':spec,'file':'ui/specs/%s/%s/presets.ts'%(cls,spec),'presets':[]}
    for m in re.finditer(r"makePresetEpWeights\(\s*'([^']+)',\s*Stats\.fromMap\(", src):
        # grab balanced block after fromMap(
        i = m.end(); depth = 1; j = i
        while depth and j < len(src):
            depth += {'(':1,')':-1}.get(src[j],0); j += 1
        block = src[i:j-1]
        # comment directly above the export
        pre = src[:m.start()].rsplit('export',1)[0]
        cm = re.findall(r'((?:^//[^\n]*\n)+)\s*$', pre, re.M)
        comment = ' '.join(l.strip('/ ').strip() for l in (cm[-1].splitlines() if cm else []))
        stats = {s: num(v) for s, v in re.findall(r'\[Stat\.Stat(\w+)\]:\s*([^,\n]+)', block)}
        pseudo = {PSEUDO.get('PseudoStat'+s, s): num(v) for s, v in re.findall(r'\[PseudoStat\.PseudoStat(\w+)\]:\s*([^,\n]+)', block)}
        line = src[:m.start()].count('\n') + 1
        entry['presets'].append({'name':m.group(1),'line':line,'comment':comment,'stats':stats,'pseudo':pseudo})
    if not entry['presets']:
        entry['note'] = 'No inline stat weights in this file (WoWSims defines none here, or imports them from another module). Not extracted.'
    weights['%s/%s'%(cls,spec)] = entry

# ---------- sets ----------
go = open(os.path.join(R,'item_sets_auto_gen.go')).read()
CRIT = MECH['CRIT_RATING_PER_CRIT_PERCENT']; HIT = MECH['HIT_RATING_PER_HIT_PERCENT']
def parse_bonus(text):
    t = text.strip().rstrip('.')
    m = re.fullmatch(r'\+(\d+) (Strength|Agility|Stamina|Intellect|Spirit|Attack Power|Ranged Attack Power|Armor|Defense)', t)
    if m:
        k = {'Attack Power':'AttackPower','Ranged Attack Power':'RangedAttackPower','Defense':'DefenseRating'}.get(m.group(2), m.group(2))
        return {k:int(m.group(1))}
    m = re.fullmatch(r'Increases damage and healing done by magical spells and effects by up to (\d+)', t)
    if m: return {'SpellDamage':int(m.group(1)),'HealingPower':int(m.group(1))}
    m = re.fullmatch(r'Increases healing done by spells and effects by up to (\d+)', t)
    if m: return {'HealingPower':int(m.group(1))}
    m = re.fullmatch(r'Increases damage done by (Arcane|Fire|Frost|Holy|Nature|Shadow) spells and effects by up to (\d+)', t)
    if m: return {m.group(1)+'Damage':int(m.group(2))}
    m = re.fullmatch(r'Improves your chance to hit(?: with spells)? by ([\d.]+)%', t)
    if m: return {'HitRating':float(m.group(1))*HIT}
    m = re.fullmatch(r'Improves your chance to get a critical strike(?: with spells)? by ([\d.]+)%', t)
    if m: return {'CritRating':float(m.group(1))*CRIT}
    m = re.fullmatch(r'Restores (\d+) mana per 5 sec', t)
    if m: return {'MP5':int(m.group(1))}
    m = re.fullmatch(r'\+(\d+) Attack Power when fighting .*', t)
    return None

sets = {}
for m in re.finditer(r'shared\.NewParsedItemSet\((\d+), "((?:[^"\\]|\\.)*)", \[\][^{]*\{[^}]*\}, map\[int32\]\[\]int32\{(.*?)\n\t\}\)', go, re.S):
    sid, name, body = int(m.group(1)), m.group(2), m.group(3)
    bonuses = []; desc = []
    for line in body.splitlines():
        s = line.strip()
        mm = re.match(r'^(//\s*)?(\d+): \{[\d, ]+\},', s)
        if mm:
            text = ' '.join(desc).strip()
            implemented = mm.group(1) is None
            st = parse_bonus(text) if implemented else None
            bonuses.append({'pieces':int(mm.group(2)),'text':text,'simImplemented':implemented,'stats':st,'valued':st is not None})
            desc = []; continue
        if s.startswith('//'):
            c = s[2:].strip()
            if not c or c.startswith('http') or c.startswith('TODO') or c.startswith('unsupported'): continue
            desc.append(c)
        elif not s: desc = [] if not desc else desc
    sets[sid] = {'name':name,'bonuses':bonuses}

# ---------- items ----------
db = json.load(open(os.path.join(R,'db.json')))
zones = {z['id']:z['name'] for z in db['zones']}
npcs = {n['id']:n for n in db['npcs']}
facs = {f['id']:f['name'] for f in db['factions']}
PROF = {1:'Alchemy',2:'Blacksmithing',3:'Enchanting',4:'Engineering',5:'Herbalism',6:'Inscription',8:'Leatherworking',9:'Mining',10:'Skinning',11:'Tailoring'}
REP = {1:'Hated',2:'Hostile',3:'Unfriendly',4:'Neutral',5:'Friendly',6:'Honored',7:'Revered',8:'Exalted'}
def src_text(s):
    k, v = next(iter(s.items()))
    z = zones.get(v.get('zoneId'), '')
    if k == 'drop':
        who = npcs.get(v.get('npcId'),{}).get('name') or v.get('otherName') or 'Drop'
        kind = 'Raid' if v.get('difficulty') == 2 else ('Dungeon' if v.get('difficulty') == 1 else 'Drop')
        return {'k':'drop','d':v.get('difficulty',0),'t':'%s: %s%s' % (kind, who, (' - '+z) if z else '')}
    if k == 'quest': return {'k':'quest','f':v.get('faction',0),'t':'Quest: %s%s' % (v.get('name','?'), (' - '+z) if z else '')}
    if k == 'soldBy': return {'k':'vendor','f':v.get('faction',0),'t':'Vendor: %s%s' % (v.get('npcName','?'), (' - '+z) if z else '')}
    if k == 'crafted': return {'k':'crafted','t':'Crafted: %s' % PROF.get(v.get('profession'), 'Profession')}
    if k == 'rep': return {'k':'rep','f':v.get('factionId',0),'t':'Reputation: %s (%s)' % (facs.get(v.get('repFactionId'),'?'), REP.get(v.get('repLevel'),'?'))}
    if k == 'pvp': return {'k':'pvp','t':'PvP reward'}
    return {'k':k,'t':k}

items = []
for i in db['items']:
    if not i.get('type') or i.get('quality',0) < 1: continue
    so = i['scalingOptions']['0']
    o = {'id':i['id'],'n':i['name'],'q':i['quality'],'t':i['type'],'il':so.get('ilvl',0),'rl':i.get('reqLvl',0)}
    for a,b in (('armorType','a'),('weaponType','w'),('handType','h'),('rangedWeaponType','r'),('weaponSpeed','sp'),('setId','set'),('factionRestriction','f'),('classAllowlist','c'),('icon','ic'),('phase','ph')):
        if i.get(a) not in (None,0,[]): o[b] = i[a]
    if i.get('unique'): o['u'] = 1
    if i.get('randomSuffixOptions'): o['rs'] = 1
    st = {STAT_NAMES[int(k)]:v for k,v in so.get('stats',{}).items() if int(k) < len(STAT_NAMES)}
    if st: o['s'] = st
    if so.get('unroundedDps'): o['dps'] = round(so['unroundedDps'],2); o['dmg'] = [so.get('weaponDamageMin'), so.get('weaponDamageMax')]
    fx = []
    for e in i.get('itemEffects',[]):
        es = {STAT_NAMES[int(k)]:v for k,v in e.get('scalingOptions',{}).get('0',{}).get('stats',{}).items() if int(k) < len(STAT_NAMES)}
        x = {'name':re.sub(r' \(\d+\)$','',e.get('buffName','')),'dur':e.get('effectDurationMs',0)/1000}
        if es: x['s'] = es
        if 'proc' in e: x['ppm'] = e['proc'].get('ppm'); x['chance'] = e['proc'].get('procChance')
        if 'onUse' in e: x['cd'] = e['onUse'].get('cooldownMs',0)/1000
        fx.append(x)
    if fx: o['fx'] = fx
    srcs = [src_text(s) for s in i.get('sources',[])]
    if srcs: o['src'] = srcs[:4]
    items.append(o)

json.dump(items, open(os.path.join(OUT,'items.json'),'w'), separators=(',',':'))
json.dump(weights, open(os.path.join(R,'weights_raw.json'),'w'), indent=1)  # superseded by tools/build_specs.py (site/data/specs.json)
json.dump(sets, open(os.path.join(OUT,'sets.json'),'w'), separators=(',',':'))
commit = open(os.path.join(R,'commit.txt')).read().split()
meta = {'source':'https://github.com/wowsims/forever','license':'MIT','commit':commit[0],'commitDate':commit[1],
        'extracted':datetime.datetime.now().isoformat(timespec='seconds'),'mechanics':MECH,
        'files':['assets/database/db.json','ui/specs/*/*/presets.ts','sim/common/forever/item_sets_auto_gen.go','ui/sim/constants/mechanics.ts']}
json.dump(meta, open(os.path.join(OUT,'meta.json'),'w'), indent=1)
print('items', len(items), 'specs with weights', sum(1 for w in weights.values() if w['presets']), '/', len(weights), 'sets', len(sets),
      'valued bonuses', sum(b['valued'] for s in sets.values() for b in s['bonuses']), '/', sum(len(s['bonuses']) for s in sets.values()))
