"""Analytical projections of the final Tableau workbook. All values are local."""
from dataclasses import dataclass
from datetime import date
from pathlib import Path
import sqlite3

DB = Path(__file__).resolve().parent/'data'/'tableau.sqlite'
EVENTS = {
    'cs': ('CrowdStrike | 2024-07-19', '2024-07-12', '2024-07-26'),
    'beryl': ('Beryl | 2024-07-08', '2024-07-01', '2024-07-15'),
}
COUNTS = 'SUM(Scheduled) n,SUM(Cancelled) c,SUM(ValidArrivals) a,SUM(DelayedArrivals) d'
CARRIER = "(:carrier='All' OR Carrier=:carrier)"
CODES = ['9E','AA','AS','B6','DL','F9','G4','HA','MQ','NK','OH','OO','UA','WN','YX']


def connect():
    db = sqlite3.connect(DB.as_uri()+'?mode=ro&immutable=1', uri=True)
    db.row_factory = sqlite3.Row
    return db


@dataclass(frozen=True)
class Scope:
    carrier: str = 'All'
    mode: str = 'carrier'
    event: str = 'cs'
    geo: str = 'defined'
    first: int = 1
    last: int = 12
    metric: str = 'cancel'
    phase: str = 'all'

    @classmethod
    def parse(cls, args):
        default = cls()
        values = {k: args.get(k, getattr(default, k)) for k in default.__dict__}
        for k in ('first','last'):
            values[k] = int(values[k])
            if not 1 <= values[k] <= 12:
                raise ValueError('Invalid month')
        options = {'carrier':['All',*CODES], 'mode':['event','carrier'], 'event':EVENTS,
                   'geo':['defined','houston'], 'metric':['cancel','delay'], 'phase':['all','pre']}
        if any(values[k] not in options[k] for k in options):
            raise ValueError('Invalid selector')
        return cls(**values)

    def params(self):
        name, start, end = EVENTS[self.event]
        return {**self.__dict__, 'eventname':name,'start':start,'end':end,
                'houston':int(self.geo=='houston' or self.event=='beryl'),
                'period':'Annual month' if self.mode=='carrier' else name,
                'july':int(self.first<=7<=self.last)}

    def ops_filter(self):
        base = CARRIER + ' AND Month BETWEEN :first AND :last'
        if self.mode=='event':
            base += ' AND Date BETWEEN :start AND :end AND (:houston=0 OR InHouston=1)'
        return base

    def route_filter(self):
        return CARRIER + ' AND Month BETWEEN :first AND :last AND Period=:period AND (:mode=\'carrier\' OR :houston=0 OR InHouston=1)'

    def traffic_filter(self, detail=False):
        geo = "(origin IN ('IAH','HOU') OR dest IN ('IAH','HOU'))" if detail else 'InHouston=1'
        return CARRIER + f" AND MONTH BETWEEN :first AND :last AND (:mode='carrier' OR (MONTH=7 AND (:houston=0 OR {geo})))"


class Reader:
    def __init__(self, db, scope):
        self.db, self.scope, self.params = db, scope, scope.params()

    def rows(self, sql, **extra):
        return [dict(row) for row in self.db.execute(sql, {**self.params, **extra})]

    def totals(self, table, condition):
        return self.rows(f'SELECT {COUNTS} FROM {table} WHERE {condition}')[0]

    def operations(self, overview=False):
        s = self.scope
        where = s.ops_filter()
        suffix = 'Clean' if s.mode=='carrier' else ('BerylHouston' if s.event=='beryl' else 'Houston' if s.geo=='houston' else '')
        measures = COUNTS + f',SUM(ExpectedCancelled{suffix}) ec,SUM(ExpectedDelayed{suffix}) ed'
        def group(cols):
            return self.rows(f'SELECT {cols},{measures} FROM ops WHERE {where} GROUP BY {cols} ORDER BY {cols}')
        result = {'totals':self.totals('ops',where),'days':group('Date'),'months':group('Month')}
        if not overview:
            result.update(cells=group('Carrier,Date'),monthCells=group('Carrier,Month'))
        return result

    def routes(self):
        where = self.scope.route_filter()
        groups = self.rows(f'SELECT Origin o,Destination b,{COUNTS} FROM routes WHERE {where} GROUP BY Origin,Destination ORDER BY n DESC,Origin,Destination')
        return {'totals':self.totals('routes',where),'routes':groups,
                'window':EVENTS[self.scope.event][1:] if self.scope.mode=='event' else None,
                'airports':{r['Origin']:[r['PlotX'],r['PlotY'],r['OriginName']] for r in self.rows('SELECT * FROM airports')}}

    def event_route_filter(self):
        return (CARRIER + " AND :july=1 AND Event=:eventname AND Date BETWEEN :start AND :end"
                " AND (:houston=0 OR Origin IN ('IAH','HOU') OR Destination IN ('IAH','HOU'))")

    def route_day(self, day):
        if date.fromisoformat(day).isoformat() != day:
            raise ValueError('Invalid route date')
        if self.scope.mode != 'event' or not self.params['start'] <= day <= self.params['end']:
            raise ValueError('Outside event window')
        return self.rows(f"""SELECT Origin o,Destination b,SUM(Cancelled) c FROM event_routes
            WHERE {self.event_route_filter()} AND Date=:day GROUP BY Origin,Destination""",day=day)

    def route_trend(self, origin, dest):
        args = {'origin':origin, 'dest':dest}
        if self.scope.mode=='carrier':
            return self.rows(f'SELECT Month x,{COUNTS} FROM routes WHERE {self.scope.route_filter()} AND Origin=:origin AND Destination=:dest GROUP BY Month ORDER BY Month',**args)
        return self.rows(f'SELECT Date x,{COUNTS} FROM event_routes WHERE {self.event_route_filter()} AND Origin=:origin AND Destination=:dest GROUP BY Date ORDER BY Date',**args)

    def traffic(self):
        cols='SUM(PASSENGERS) pax,SUM(SEATS) seats,SUM(RPM) rpm,SUM(ASM) asm'
        return {'series':self.rows(f'SELECT carrier,MONTH m,{cols} FROM traffic_chart WHERE {self.scope.traffic_filter()} GROUP BY carrier,MONTH ORDER BY carrier,MONTH')}

    def traffic_page(self, term, page):
        where = self.scope.traffic_filter(True) + " AND (:term='' OR origin=:term OR dest=:term OR carrier=:term)"
        args={'term':term.strip().upper()[:12], 'offset':max(0,page)*50}
        return {'count':self.rows(f'SELECT COUNT(*) n FROM traffic WHERE {where}',**args)[0]['n'],
                'rows':self.rows(f'SELECT * FROM traffic WHERE {where} ORDER BY PASSENGERS DESC,MONTH,carrier,origin,dest LIMIT 50 OFFSET :offset',**args)}

    def finance(self):
        airline = self.rows("""SELECT *, CAST(substr(period,6,2) AS INTEGER) qmonth FROM financialannual
            WHERE (:carrier='All' OR group_id=:carrier) AND :first<=:last AND qmonth<=:last AND qmonth+2>=:first
            AND (:mode='carrier' OR (:july=1 AND qmonth=7)) ORDER BY group_id,period""")
        parents=self.rows("""SELECT * FROM financial WHERE :first<=:last AND :first<=9 AND :last>=7
            AND (:mode='carrier' OR (:july=1 AND (:houston=0 OR HasHoustonRecords=1 OR :carrier<>'All')))
            ORDER BY q3_revenue_usd_m IS NULL,q3_revenue_usd_m DESC""")
        return {'airline':airline, 'parents':[r for r in parents if self.applies(r['group_id'])]}

    def applies(self, group):
        s=self.scope
        if s.carrier=='All': return True
        if s.carrier=='HA' and s.mode=='carrier':
            return (group=='HA' and s.first<=9) or (group=='ALK' and s.last>=9)
        if s.carrier=='HA': return group=='HA'
        return s.carrier in [x['Carrier'] for x in self.rows('SELECT Carrier FROM airlines WHERE "Group"=:g',g=group)]

    def evidence(self):
        base = """ :first<=:last AND (:phase='all' OR phase='pre_event')
             AND (:mode='carrier' OR (:july=1 AND (:houston=0 OR HasHoustonRecords=1 OR :carrier<>'All' OR "Group"='EVENT_CONTEXT')))"""
        src=self.rows(f"""SELECT * FROM evidence WHERE {base} AND (:mode='carrier' OR
            (:event='beryl' AND EventRelevance<>'CrowdStrike') OR (:event='cs' AND EventRelevance<>'Beryl')) ORDER BY SourceID,"Group" """)
        pol=self.rows(f"""SELECT * FROM policy WHERE {base} AND (:mode='carrier' OR
            (:event='beryl' AND EventRelevance='Beryl') OR (:event='cs' AND EventRelevance<>'Beryl')) ORDER BY parent_group,phase,category_cn""")
        s=self.scope
        def policy_applies(row):
            if s.carrier=='HA' and s.mode=='carrier': return self.applies(row['Group'])
            return s.carrier=='All' or s.carrier in row['bts_carriers_july2024'].replace(' ','').split('/')
        return {'sources':[r for r in src if r['Group']=='EVENT_CONTEXT' or self.applies(r['Group'])],
                'policy':[r for r in pol if policy_applies(r)]}

    def audit(self):
        condition = f'{CARRIER} AND :july=1 AND Event=:eventname'
        geo = condition+' AND (:houston=0 OR InHouston=1)'
        suffix='Houston' if self.params['houston'] else ''
        cols=COUNTS+f',SUM(ExpectedCancelledEvent{suffix}) ec,SUM(ExpectedDelayedEvent{suffix}) ed'
        def profile(dims,series):
            return self.rows(f'SELECT {dims},{cols} FROM event_days WHERE {geo} AND CausalLimit=:series GROUP BY {dims} ORDER BY {dims}',series=series)
        return {'days':profile('RelativeDay','Observed'),'baseline':profile('RelativeDay','Baseline'),
                'cells':profile('Carrier,RelativeDay','Observed'),
                'sensitivity':self.rows(f"""SELECT * FROM sensitivity WHERE {condition}
                    AND Scope=CASE WHEN :houston=1 THEN 'Houston' ELSE 'US network' END ORDER BY Carrier,Scenario"""),
                'coverage':self.rows(f"""SELECT * FROM coverage WHERE {condition}
                    AND Scope=CASE WHEN :geo='houston' THEN 'Houston matched' ELSE 'Defined scope' END ORDER BY Carrier"""),
                'timing':self.rows(f'SELECT HourFromAnchor x,OfficialAnchor,TimeBasis,{COUNTS},SUM(Diverted) diverted FROM timing WHERE {geo} GROUP BY HourFromAnchor ORDER BY HourFromAnchor')}
