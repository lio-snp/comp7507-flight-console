"""Rebuild the offline SQLite projection from an accepted, read-only TWBX.

Requires tableauhyperapi only for this build. No Tableau connection at runtime.
"""
import argparse
import hashlib
import json
from pathlib import Path
import sqlite3
import tempfile
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from tableauhyperapi import Connection, HyperProcess, Telemetry

ROOT = Path(__file__).resolve().parents[1]
TABLE = '"Extract"."Extract"'
COUNTS = 'Scheduled Cancelled ValidArrivals DelayedArrivals'
EXPECT = 'ExpectedCancelled ExpectedDelayed ExpectedCancelledClean ExpectedDelayedClean ExpectedCancelledHouston ExpectedDelayedHouston ExpectedCancelledBerylHouston ExpectedDelayedBerylHouston'


def fields(names):
    return ', '.join(f'"{col}"' for col in names.split())


def summed(names):
    return ', '.join(f'SUM("{col}") AS "{col}"' for col in names.split())


def grouped(dimensions, measures, condition=''):
    return f'SELECT {fields(dimensions)}, {summed(measures)} FROM {TABLE} {condition} GROUP BY {fields(dimensions)}'


def native(value):
    return value if isinstance(value, (type(None), str, int, float, bytes)) else str(value)


def project(db, conn, name, query):
    with conn.execute_query(query) as result:
        cols = [c.name.unescaped for c in result.schema.columns]
        db.execute(f'CREATE TABLE "{name}" (' + ','.join(f'"{c}"' for c in cols) + ')')
        marks = ','.join('?' for _ in cols)
        db.executemany(f'INSERT INTO "{name}" VALUES ({marks})',
                       (tuple(native(v) for v in row) for row in result))


def build(package, destination):
    manifest = {'workbook': package.name, 'sha256': hashlib.sha256(package.read_bytes()).hexdigest(),
                'extracts': {}, 'checks': {}}
    simple = ('coverage', 'evidence', 'financial', 'financialannual', 'policy', 'sensitivity', 'timing')
    tables = {name: [(name, f'SELECT * FROM {TABLE}')] for name in simple}
    tables.update({
        'operations': [('ops', f'SELECT {fields("Date Month Carrier InHouston " + COUNTS + " " + EXPECT)} FROM {TABLE}'),
                       ('airlines', f'SELECT DISTINCT "Carrier","Operator","Parent","Group" FROM {TABLE}')],
        'routesannual': [('routes', f'SELECT {fields("Period Month Carrier InHouston Origin Destination " + COUNTS)} FROM {TABLE}')],
        'route-local': [('airports', f'SELECT DISTINCT "Origin","OriginName","PlotX","PlotY" FROM {TABLE} WHERE "Vertex"=1')],
        'monthly': [('traffic', f'SELECT * FROM {TABLE}')],
        'monthlyannual': [('traffic_chart', grouped('MONTH carrier', 'PASSENGERS SEATS RPM ASM', '').replace(' FROM ', ', CASE WHEN origin IN (\'IAH\',\'HOU\') OR dest IN (\'IAH\',\'HOU\') THEN 1 ELSE 0 END AS InHouston FROM ') + ', InHouston')],
        'events': [('event_routes', f'SELECT {fields("Event Date Carrier Origin Destination " + COUNTS)} FROM {TABLE}')],
        'eventtrend': [('event_days', grouped('Event RelativeDay Carrier InHouston CausalLimit', COUNTS +
            ' ExpectedCancelledEvent ExpectedDelayedEvent ExpectedCancelledEventHouston ExpectedDelayedEventHouston'))]
    })
    with tempfile.TemporaryDirectory() as work, ZipFile(package) as archive:
        scratch = Path(work)
        xml = ET.fromstring(archive.read(next(n for n in archive.namelist() if n.endswith('.twb'))))
        manifest['dashboards'] = {x.get('name'): sorted({z.get('name') for z in x.iter('zone') if z.get('name')})
                                  for x in xml.findall('./dashboards/dashboard')}
        manifest['map_bounds'] = xml.find('.//mapped-image/mapping').attrib
        with sqlite3.connect(destination) as db, HyperProcess(
                Telemetry.DO_NOT_SEND_USAGE_DATA_TO_TABLEAU, parameters={'log_config': ''}) as hyper:
            for src, jobs in tables.items():
                local = scratch / (src + '.hyper')
                local.write_bytes(archive.read('Data/Extracts/' + local.name))
                with Connection(hyper.endpoint, str(local)) as conn:
                    manifest['extracts'][src] = conn.execute_scalar_query(f'SELECT COUNT(*) FROM {TABLE}')
                    for name, sql in jobs:
                        project(db, conn, name, sql)
                    if src == 'operations':
                        for key, cond in {
                            'annual': 'TRUE', '9E annual': '"Carrier"=\'9E\'',
                            'CrowdStrike': '"Date" BETWEEN DATE \'2024-07-12\' AND DATE \'2024-07-26\'',
                            'Beryl': '"Date" BETWEEN DATE \'2024-07-01\' AND DATE \'2024-07-15\' AND "InHouston"=1',
                            '9E CrowdStrike': '"Carrier"=\'9E\' AND "Date" BETWEEN DATE \'2024-07-12\' AND DATE \'2024-07-26\''
                        }.items():
                            values = conn.execute_list_query(f'SELECT {summed(COUNTS)} FROM {TABLE} WHERE {cond}')[0]
                            manifest['checks'][key] = dict(zip(COUNTS.split(), values))
            for table, cols in [('ops','Carrier,Month,Date'), ('routes','Period,Month,Carrier,Origin,Destination'),
                                ('event_routes','Event,Origin,Destination,Carrier,Date'), ('traffic','MONTH,carrier'),
                                ('traffic_chart','MONTH,carrier'), ('event_days','Event,CausalLimit,Carrier')]:
                db.execute(f'CREATE INDEX "{table}_scope" ON "{table}" ({cols})')
            db.execute('PRAGMA user_version=1')
        (ROOT/'assets'/'census-map.png').write_bytes(archive.read('Image/US Census 2024 outlines.png'))
    return manifest


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('workbook', type=Path)
    args = parser.parse_args()
    out = ROOT/'data'/'tableau.sqlite'
    with tempfile.TemporaryDirectory(dir=out.parent) as staging:
        temp = Path(staging)/out.name
        manifest = build(args.workbook.expanduser(), temp)
        temp.replace(out)
    (out.parent/'tableau-source.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+'\n')
