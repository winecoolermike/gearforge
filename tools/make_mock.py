#!/usr/bin/env python3
"""Build site/data/mock-character.json: a SAMPLE level-21 Alliance shaman.
The character is made up; every item is a real item from the WoWSims Forever database, and the JSON is
shaped like Blizzard's /profile/wow/character/{name}-{surname}/equipment response (retail/classic shape;
Forever-specific differences unconfirmed until a live call is made)."""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
items = {i['id']: i for i in json.load(open(os.path.join(ROOT,'site','data','items.json')))}
def pick(pred, key=lambda i: i['rl']):
    c = sorted([i for i in items.values() if pred(i)], key=lambda i:(key(i), i['id']))
    return c[len(c)//2]['id'] if c else None
mh = pick(lambda i: i['t']==13 and i.get('w')==4 and i.get('h') in (1,2) and 15<=i['rl']<=19 and i.get('src') and not i.get('rs') and i.get('f',1)!=2)
sh = pick(lambda i: i['t']==13 and i.get('w')==7 and 14<=i['rl']<=19 and i.get('src') and not i.get('rs') and i.get('f',1)!=2)
GEAR = [('NECK',273088),('SHOULDER',5404),('BACK',6629),('CHEST',6473),('WRIST',1974),('HANDS',252495),('WAIST',252429),
        ('LEGS',1934),('FEET',253895),('FINGER_1',1156),('MAIN_HAND',mh),('OFF_HAND',sh)]
SLOTNAME = {'NECK':'Neck','SHOULDER':'Shoulders','BACK':'Back','CHEST':'Chest','WRIST':'Wrist','HANDS':'Hands','WAIST':'Waist','LEGS':'Legs','FEET':'Feet','FINGER_1':'Ring 1','MAIN_HAND':'Main Hand','OFF_HAND':'Off Hand'}
QUAL = {1:'COMMON',2:'UNCOMMON',3:'RARE',4:'EPIC'}
BLZ = {'Strength':'STRENGTH','Agility':'AGILITY','Stamina':'STAMINA','Intellect':'INTELLECT','Spirit':'SPIRIT','Armor':'ARMOR'}
eq = []
for slot, iid in GEAR:
    i = items[iid]
    e = {'item':{'key':{'href':'https://us.api.blizzard.com/data/wow/item/%d?namespace=static-forever-us'%iid},'id':iid},
         'slot':{'type':slot,'name':SLOTNAME[slot]},'quantity':1,
         'quality':{'type':QUAL.get(i['q'],'COMMON'),'name':QUAL.get(i['q'],'COMMON').title()},
         'name':i['n'],'level':{'value':i['il'],'display_string':'Item Level %d'%i['il']},
         'requirements':{'level':{'value':i['rl'],'display_string':'Requires Level %d'%i['rl']}} if i['rl'] else {},
         'stats':[{'type':{'type':BLZ.get(k,k.upper()),'name':k},'value':v} for k,v in i.get('s',{}).items() if k!='Armor']}
    if i.get('s',{}).get('Armor'): e['armor'] = {'value':i['s']['Armor']}
    if i.get('dps'): e['weapon'] = {'damage':{'min_value':i['dmg'][0],'max_value':i['dmg'][1]},'attack_speed':{'value':int(i.get('sp',0)*1000)},'dps':{'value':i['dps']}}
    eq.append(e)
mock = {'_sample': 'SAMPLE DATA - invented character, real WoWSims Forever item IDs. Not a real player.',
  'profile': {'name':'Sample','surname':'Stormcaller','level':21,'faction':{'type':'ALLIANCE','name':'Alliance'},
              'character_class':{'id':7,'name':'Shaman'},'ruleset':{'id':2,'name':'Normal'},'race':{'id':3,'name':'Dwarf'}},
  'equipment': {'character':{'name':'Sample'},'equipped_items':eq}}
json.dump(mock, open(os.path.join(ROOT,'site','data','mock-character.json'),'w'), indent=1)
print('mainhand', mh, items[mh]['n'], items[mh]['rl'], '| shield', sh, items[sh]['n'], items[sh]['rl'])
