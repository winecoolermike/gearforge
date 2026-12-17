#!/usr/bin/env python3
"""Extract enchants from the WoWSims Forever database (MIT) into site/data/enchants.json.
Usage: python3 tools/extract_enchants.py path/to/db.json
Each enchant: id (effectId), sp (spellId), n, ic, t (item type it goes on), xt (extra types), et (2H=1/shield=2/off-hand=5),
s (stats), wd (bonus weapon damage), fx (stat proc), c (class allow list), ph (phase), lv (formula level from WoWSims), src (where to get it)."""
import json, os, sys
S = ['Strength','Agility','Stamina','Intellect','HealingPower','SpellDamage','ArcaneDamage','FireDamage','FrostDamage','HolyDamage','NatureDamage','ShadowDamage','SpellPiercing','Spirit','AttackPower','RangedAttackPower','FeralAttackPower','HitRating','CritRating','HasteRating','ArmorPenetration','ExpertiseRating','DefenseRating','BlockRating','BlockValue','DodgeRating','ParryRating','Armor','BonusArmor','Health','Mana','MP5','ArcaneResistance','FireResistance','FrostResistance','NatureResistance','ShadowResistance','PhysicalDamage','ArmorNoMods','HP5']
db = json.load(open(sys.argv[1] if len(sys.argv) > 1 else 'research/db.json'))
zones = {z['id']: z['name'] for z in db['zones']}
npcs = {n['id']: n for n in db['npcs']}
facs = {f['id']: f['name'] for f in db['factions']}
PROF = {1:'Alchemy',2:'Blacksmithing',3:'Enchanting',4:'Engineering',5:'Herbalism',6:'Inscription',8:'Leatherworking',9:'Mining',10:'Skinning',11:'Tailoring'}
REP = {1:'Hated',2:'Hostile',3:'Unfriendly',4:'Neutral',5:'Friendly',6:'Honored',7:'Revered',8:'Exalted'}
def src_text(s):
    k, v = next(iter(s.items()))
    z = zones.get(v.get('zoneId'), '')
    if k == 'drop':
        who = npcs.get(v.get('npcId'), {}).get('name') or v.get('otherName') or 'Drop'
        kind = 'Raid' if v.get('difficulty') == 2 else ('Dungeon' if v.get('difficulty') == 1 else 'Drop')
        return {'k': 'drop', 'd': v.get('difficulty', 0), 't': '%s: %s%s' % (kind, who, (' - ' + z) if z else '')}
    if k == 'quest': return {'k': 'quest', 'f': v.get('faction', 0), 't': 'Quest: %s%s' % (v.get('name', '?'), (' - ' + z) if z else '')}
    if k == 'soldBy': return {'k': 'vendor', 'f': v.get('faction', 0), 't': 'Vendor: %s%s' % (v.get('npcName', '?'), (' - ' + z) if z else '')}
    if k == 'crafted': return {'k': 'crafted', 't': 'Crafted: %s' % PROF.get(v.get('profession'), 'Profession')}
    if k == 'rep': return {'k': 'rep', 't': 'Reputation: %s (%s)' % (facs.get(v.get('repFactionId'), '?'), REP.get(v.get('repLevel'), '?'))}
    return {'k': k, 't': k}
out = []
for e in db['enchants']:
    o = {'id': e['effectId'], 'sp': e['spellId'], 'n': e['name'], 'ic': e.get('icon', ''), 't': e['type'], 'q': e.get('quality', 1), 'ph': e.get('phase', 1)}
    if e.get('itemId'): o['item'] = e['itemId']
    st = {S[i]: v for i, v in enumerate(e.get('stats', [])) if v and i < len(S)}
    if st: o['s'] = st
    if e.get('extraTypes'): o['xt'] = e['extraTypes']
    if e.get('enchantType'): o['et'] = e['enchantType']
    if e.get('weaponDamage'): o['wd'] = e['weaponDamage']
    if e.get('classAllowlist'): o['c'] = e['classAllowlist']
    if e.get('lvl'): o['lv'] = e['lvl']
    for fx in e.get('enchantEffects') or []:
        fs = {S[int(k)]: v for k, v in fx.get('scalingOptions', {}).get('0', {}).get('stats', {}).items() if int(k) < len(S)}
        ppm = (fx.get('proc') or {}).get('ppm')
        o.setdefault('fx', []).append({'name': fx.get('buffName', '').split(' (')[0], 'dur': fx.get('effectDurationMs', 0) / 1000, 's': fs, 'ppm': ppm})
    if e.get('procKind') and 'fx' not in o: o['proc'] = 1
    if e.get('pseudoStats') and any(e['pseudoStats']): o['proc'] = 1
    srcs = [src_text(s) for s in e.get('sources', [])]
    if srcs: o['src'] = srcs[:4]
    out.append(o)
here = os.path.dirname(os.path.abspath(__file__))
json.dump(out, open(os.path.join(here, '..', 'site', 'data', 'enchants.json'), 'w'), separators=(',', ':'))
print(len(out), 'enchants')
