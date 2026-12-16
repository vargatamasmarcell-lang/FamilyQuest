"""OSM közigazgatási határok exportja. A frissítés lépéseit a TELEPITES.md írja le."""
import json
from pathlib import Path
import sys

import osmium
from shapely import coverage_is_valid, from_geojson
from shapely.geometry import mapping
from shapely.ops import polylabel

codes = set('BA BE BK BU BZ CS FE GS HB HE JN KE NO PE SO SZ TO VA VE ZA'.split())
factory = osmium.geom.GeoJSONFactory()
regions = {}


class Counties(osmium.SimpleHandler):
    def area(self, area):
        tags = area.tags
        iso = tags.get('ISO3166-2', '')
        if (tags.get('admin_level') != '6' or tags.get('boundary') != 'administrative'
                or not iso.startswith('HU-') or area.from_way()):
            return
        geometry = from_geojson(factory.create_multipolygon(area))
        if not geometry.is_valid or geometry.is_empty or iso in regions:
            raise ValueError(f'Hibás vagy ismételt határ: {iso}')
        if len(geometry.geoms) == 1:
            geometry = geometry.geoms[0]
        name = tags['name'].removesuffix(' vármegye').removesuffix(' megye')
        regions[iso] = (name, area.orig_id(), geometry)


Counties().apply_file(sys.argv[1], locations=True)
if set(regions) != {'HU-' + code for code in codes} or not coverage_is_valid(
        [region[2] for region in regions.values()]):
    raise ValueError('Hiányos vagy átfedő vármegyehatárok')

features = []
for iso, (name, relation, geometry) in sorted(regions.items()):
    # A felirat a sokszög belsejébe kerüljön, Pest esetén is a fővároson kívül.
    polygon = geometry if geometry.geom_type == 'Polygon' else max(geometry.geoms, key=lambda g: g.area)
    label = polylabel(polygon, tolerance=0.001)
    features.append(dict(type='Feature', id=iso, properties=dict(
        name=name, relation=relation, label=[round(label.x, 6), round(label.y, 6)]),
        geometry=mapping(geometry)))

collection = dict(type='FeatureCollection', source='OpenStreetMap contributors / Geofabrik Hungary',
                  license='ODbL-1.0', timestamp=sys.argv[2], features=features)
Path('geo/counties.geojson').write_text(
    json.dumps(collection, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
