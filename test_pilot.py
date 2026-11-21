"""Numerical acceptance against Aviation Offline Routes.twbx and the local Dash service."""
import json
import math
from pathlib import Path
from app import app

ROOT = Path(__file__).resolve().parent
client = app.server.test_client()
manifest = json.loads((ROOT/'data/tableau-source.json').read_text())
assert client.get('/').status_code == client.get('/_dash-layout').status_code == 200


def read(view, **scope):
    response = client.get('/study/'+view, query_string=scope)
    assert response.status_code == 200, response.data[:300]
    return response.json


def counts(values):
    return dict(zip(('n','c','a','d'),(values[k] for k in ('Scheduled','Cancelled','ValidArrivals','DelayedArrivals'))))


cases = {'annual': {}, '9E annual': {'carrier':'9E'}, 'CrowdStrike': {'mode':'event'},
         'Beryl': {'mode':'event','event':'beryl'}, '9E CrowdStrike': {'mode':'event','carrier':'9E'}}
for name, scope in cases.items():
    expected = counts(manifest['checks'][name])
    op, network = read('operations',**scope), read('routes',**scope)
    assert op['totals'] == network['totals'] == expected
    assert {k:sum(r[k] for r in op['days']) for k in expected} == expected
    assert {k:sum(r[k] for r in network['routes']) for k in expected} == expected

for date, expected in [('2024-07-08', 932), ('2024-07-09', 132)]:
    by_route = read('route-day', day=date, **cases['Beryl'])
    assert sum(r['c'] for r in by_route) == expected
assert read('route-day', day='2024-07-08', carrier='9E', **cases['Beryl']) == []
assert client.get('/study/route-day?mode=event&event=beryl&day=2024-07-16').status_code == 400

nine = cases['9E CrowdStrike']
cs = read('operations', **nine)
assert cs['days'][0]['Date']=='2024-07-12' and cs['days'][-1]['Date']=='2024-07-26'
assert math.isclose(sum(r['ec'] for r in cs['days']),353.0454342447275)
assert math.isclose(sum(r['ed'] for r in cs['days']),1615.7592033040564)
audit = read('audit', **nine)
assert [r['RelativeDay'] for r in audit['days']] == list(range(-7,8))
assert sum(r['n'] for r in audit['days']) == 8520
assert math.isclose(sum(r['ec'] for r in audit['baseline']),353.0454342447275)
assert {(r['OutcomeWindow'],r['Scheduled'],r['Cancelled']) for r in audit['sensitivity']}=={('Jul19-Jul31',7320,853)}
assert {r['OfficialAnchor'] for r in audit['timing']}=={'2024-07-19T04:09:00Z'}

traffic = read('traffic', **nine)['series']
assert len(traffic)==1 and traffic[0]==dict(carrier='9E',m=7,pax=991747,seats=1195095,rpm=458746613,asm=547515689)
monthly = read('records', **nine)
assert monthly['count']>=len(monthly['rows']) and {r['MONTH'] for r in monthly['rows']}=={7}
f = read('finance', **nine)
assert [(r['group_id'], r['q3_revenue_usd_m'], r['q3_opex_usd_m'], r['q3_operating_income_usd_m']) for r in f['airline']] == [('9E',143.810043,222.616738,-78.806694)]
assert [(r['group_id'],r['OwnedOperators'],r['q3_revenue_usd_m']) for r in f['parents']]==[('DAL','9E/DL',15677)]
e = read('evidence', phase='pre',**nine)
assert {r['Group'] for r in e['policy']}=={'DAL'}
assert all(r['Phase']=='pre_event' for r in e['sources'])
assert any(r['SourceID']=='P02' and r['Group']=='DAL' for r in e['sources'])
assert read('finance', **nine, o='IAH',b='ATL')==f
assert read('evidence',phase='pre',**nine, o='IAH',b='ATL')==e

for event,days in [('cs',('2024-07-12','2024-07-26')),('beryl',('2024-07-01','2024-07-15'))]:
    geo={'mode':'event','event':event,'geo':'houston'}
    ops=read('operations',**geo)
    routes=read('routes',**geo)
    assert (ops['days'][0]['Date'],ops['days'][-1]['Date'])==days
    assert ops['totals']==routes['totals']
    assert all({r['o'],r['b']} & {'IAH','HOU'} for r in routes['routes'])
    for r in routes['routes'][:2]:
        trend=read('trend',o=r['o'],b=r['b'],**geo)
        assert all(sum(row[k] for row in trend)==r[k] for k in ('n','c','a','d'))
assert read('overview',carrier='9E',mode='event',event='beryl')['totals']['n'] is None
empty=read('audit',carrier='9E',mode='event',event='beryl')
assert empty['coverage'][0]['Scheduled']==0 and 'No retained' in empty['coverage'][0]['CoverageState']
assert not empty['days']
for scope in ({'first':8,'last':3},{'first':8,'last':12,'mode':'event'}):
    assert all(v is None for v in read('overview',**scope)['totals'].values())
    assert not read('traffic',**scope)['series']
    assert not read('audit',**scope)['timing']
assert {r['group_id'] for r in read('finance',carrier='HA',first=9,last=9)['parents']}=={'HA','ALK'}
assert not read('finance',first=1,last=3)['parents']
print("PASS · Hyper reconciliation, exact event windows and four KPI denominators, 9E → Delta, whole-month T-100, quarterly entities, source phases, empty selections, route trends and sensitivity windows.")
