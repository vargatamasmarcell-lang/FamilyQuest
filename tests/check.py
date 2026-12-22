"""Ellenőrzés a projekt gyökeréből, opcionálisan a generált adatkönyvtárral."""
import gzip
import json
import re
import struct
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

for name in ['index.html', 'style.css', 'app.js', 'adventure.js', 'routing.js', 'adventure.css', 'weather.js', 'weather.css', 'planner.js', 'planner.css', 'discovery.js', 'facilities.js', 'sw.js', 'icons/icon.svg',
             'counties.js', 'counties.css', 'map-ui.js', 'map.css', 'basemap.js',
             'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/leaflet.LICENSE',
             'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', 'vendor/maplibre-gl.LICENSE',
             'vendor/leaflet-maplibre-gl.js', 'vendor/leaflet-maplibre-gl.LICENSE',
             'auth.js', 'sync.js', 'supabase-config.js', 'vendor/supabase-auth.min.js',
             'vendor/supabase-auth.LICENSE', 'vendor/tslib.LICENSE',
             'vendor/supercluster.min.js', 'vendor/supercluster.LICENSE', 'vendor/kdbush.LICENSE']:
    assert Path(name).stat().st_size, name
config = Path('supabase-config.js').read_text()
assert re.fullmatch(r"window.familyQuestSupabase = Object.freeze\(\{\s*"
                    r"(?:projectRef: '',\s*publishableKey: ''|"
                    r"projectRef: '[a-z0-9]{20}',\s*publishableKey: 'sb_publishable_[a-zA-Z0-9_-]+')"
                    r"\s*\}\);", config[config.index('window.'):].strip())
for icon in json.loads(Path('manifest.webmanifest').read_text())['icons']:
    png = Path(icon['src']).read_bytes()
    assert png[:8] == b'\x89PNG\r\n\x1a\n'
    assert struct.unpack('>II', png[16:24]) == tuple(map(int, icon['sizes'].split('x')))

if len(sys.argv) > 1:
    root = Path(sys.argv[1])
    assert 'ODbL' in (root / 'LICENSE.txt').read_text()
    with gzip.open(root / 'roads.bin', 'rb') as roads:
        magic, nodes, edges = struct.unpack('<4sII', roads.read(12))
        assert magic == b'FQR1' and 100000 <= nodes <= 3000000 and 100000 <= edges <= 4000000
        assert len(roads.read()) >= 3 * nodes + 2 * edges
        print('Úthálózat', nodes, edges)
    with gzip.open(root / 'speeds.bin', 'rb') as speed_file:
        speeds = speed_file.read()
        assert len(speeds) == edges and min(speeds) > 0 and max(speeds) <= 130
    services = json.loads((root / 'nearby' / 'services.json').read_text())
    assert services['license']=='ODbL-1.0' and services['updated']
    for kind in ['parking', 'toilets']:
        rows = services[kind]
        assert rows and rows == sorted(rows)
        assert len({row[2] for row in rows}) == len(rows)
        for lat, lon, ref, tags in rows:
            assert 45 < lat < 49 and 15 < lon < 24
            assert re.fullmatch(r'(node|way|relation)/[0-9]+', ref)
            assert tags.get('access', 'yes') in ('yes', 'public', 'permissive')
        print(kind,len(rows))
    seen = set()
    for key in ['zoo', 'castle', 'food', 'park', 'play', 'water', 'museum']:
        data = json.loads((root / f'{key}.json').read_text())
        assert data['source'] and data['updated'] and data['license'] == 'ODbL-1.0', key
        assert data['elements'], key
        for item in data['elements']:
            uid = item['type'], item['id']
            assert uid[0] in ('node', 'way', 'relation') and isinstance(uid[1], int), uid
            assert uid not in seen, uid
            seen.add(uid)
            assert 45 < item['lat'] < 49 and 15 < item['lon'] < 24, uid
            assert isinstance(item['tags'], dict), uid
            if 'city' in item:
                assert isinstance(item['city'], str) and item['city'].strip(), uid
                assert not item['tags'].get('addr:city'), uid
        print(key, len(data['elements']))

geo = json.loads(Path('geo/counties.geojson').read_text())
assert geo['type'] == 'FeatureCollection' and geo['license'] == 'ODbL-1.0'
codes = 'BA BE BK BU BZ CS FE GS HB HE JN KE NO PE SO SZ TO VA VE ZA'.split()
assert sorted(f['id'] for f in geo['features']) == ['HU-' + code for code in codes]
for region in geo['features']:
    assert region['properties']['name'] and region['properties']['relation']
    assert region['geometry']['type'] in ('Polygon', 'MultiPolygon')

mini = ET.parse('geo/mini.svg').getroot()
assert mini.find(".//*[@id='country']") is not None
assert sorted(path.get('id') for path in mini.findall('.//{*}path') if path.get('d')) == [
    'HU-' + code for code in codes]
