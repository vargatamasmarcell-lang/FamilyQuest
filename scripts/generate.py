from pathlib import Path
import sys
import osmium
import json
from shapely import STRtree
from shapely.geometry import Point, shape
from datetime import datetime, timezone

keys = [
    "zoo", "castle", "food",
    "park", "play", "water", "museum"
]

places = {key: {} for key in keys}
boundaries = []
municipalities = []
factory = osmium.geom.GeoJSONFactory()

# Kizárólag az adatlapon megjelenő címkéket adjuk tovább.
PLACE_TAGS = (
    "name", "name:hu", "addr:city", "opening_hours", "indoor", "outdoor",
    "location", "tourism", "leisure", "outdoor_seating", "indoor_seating",
    "parking", "parking:fee", "toilets", "toilets:access", "toilets:wheelchair",
    "toilets:fee", "changing_table", "changing_table:location", "diaper",
    "wheelchair", "wheelchair:description:hu", "dog", "dog:conditional",
    "fee", "fee:conditional", "charge"
)
services = {"parking": {}, "toilets": {}}


def service(tags):
    kind = tags.get('amenity')
    if kind not in services or tags.get('access', 'yes') not in ('yes', 'public', 'permissive'):
        return None
    if tags.get('access:conditional') or tags.get('disused') == 'yes':
        return None
    if kind == 'parking' and (tags.get('parking') in ('private', 'customers') or
            any(tags.get(k, 'yes') not in ('yes', 'public', 'permissive')
                for k in ('vehicle', 'motor_vehicle', 'motorcar'))):
        return None
    return kind


def wanted(tags):
    return category(tags) or service(tags)


def category(t):
    if t.get("access") in ("private", "no"):
        return None
    if t.get("tourism") in ("zoo", "aquarium"):
        return "zoo"
    if t.get("historic") in ("castle", "palace"):
        return "castle"
    if t.get("amenity") == "restaurant":
        return "food"
    if t.get("tourism") == "theme_park" or t.get("leisure") == "amusement_park":
        return "park"
    if t.get("leisure") == "playground":
        return "play"
    if t.get("leisure") in ("water_park", "swimming_area", "beach_resort"):
        return "water"
    if t.get("amenity") == "public_bath":
        return "water"
    if t.get("leisure") == "sports_centre" and "swimming" in t.get("sport", "").split(";"):
        return "water"
    if t.get("tourism") in ("museum", "gallery"):
        return "museum"
    return None

def add(kind, oid, tags, lat, lon):
    t = dict(tags)
    facility = service(t)
    if facility:
        # A külön index nem növeli a hét kategória elemszámát.
        ref = f"{kind}/{oid}"
        flags = {k: t[k] for k in ("fee", "fee:conditional", "wheelchair",
                 "changing_table", "diaper", "access", "opening_hours") if k in t}
        services[facility][ref] = [round(lat, 6), round(lon, 6), ref, flags]
    key = category(t)
    if not key:
        return
    places[key][f"{kind}:{oid}"] = {
        "type": kind,
        "id": oid,
        "lat": round(lat, 6),
        "lon": round(lon, 6),
        "tags": {k: t[k] for k in PLACE_TAGS if k in t}
    }

class Handler(osmium.SimpleHandler):
    def node(self, n):
        if wanted(dict(n.tags)) and n.location.valid():
            add("node", n.id, n.tags,
                n.location.lat, n.location.lon)

    def way(self, w):
        if not wanted(dict(w.tags)):
            return
        pts = [
            (n.location.lat, n.location.lon)
            for n in w.nodes
            if n.location.valid()
        ]
        if pts:
            add("way", w.id, w.tags,
                sum(p[0] for p in pts) / len(pts),
                sum(p[1] for p in pts) / len(pts))

    def area(self, a):
        tags = dict(a.tags)
        town = (tags.get('boundary') == 'administrative' and
                tags.get('admin_level') == '8' and tags.get('name'))
        if not town and not wanted(tags):
            return
        try:
            geom = shape(json.loads(
                factory.create_multipolygon(a)
            ))
            if town:
                boundaries.append(geom)
                municipalities.append(town)
                return
            p = geom.representative_point()
            kind = "way" if a.from_way() else "relation"
            add(kind, a.orig_id(), a.tags, p.y, p.x)
        except (RuntimeError, ValueError, osmium.InvalidLocationError) as error:
            print(f"Hibás terület ({a.orig_id()}): {error}", file=sys.stderr)

Handler().apply_file(
    sys.argv[1],
    locations=True
)

missing = [key for key, items in places.items() if not items]
if missing:
    raise RuntimeError("Üres kategóriák: " + ", ".join(missing))

# A címmel megadott település az elsődleges. Határon fekvő, több
# településhez tartozó pontot nem sorolunk be találomra.
if not boundaries:
    raise RuntimeError("Hiányoznak a településhatárok")
index = STRtree(boundaries)
for items in places.values():
    for item in items.values():
        if item['tags'].get('addr:city'):
            continue
        point = Point(item['lon'], item['lat'])
        matches = index.query(point, predicate='covered_by')
        if len(matches) == 1:
            item['city'] = municipalities[matches[0]]

output = Path(sys.argv[2])
output.mkdir(parents=True, exist_ok=True)
updated = datetime.now(timezone.utc).isoformat()

for key, items in places.items():
    with open(output / f"{key}.json", "w", encoding="utf-8") as f:
        json.dump({
            "source": "OpenStreetMap contributors",
            "license": "ODbL-1.0",
            "updated": updated,
            "elements": list(items.values())
        }, f, ensure_ascii=False, separators=(",", ":"))
    print(key, len(items))

with open(output / "LICENSE.txt", "w", encoding="utf-8") as f:
    f.write(
        "Data: OpenStreetMap contributors\n"
        "Source: Geofabrik Hungary extract\n"
        "License: ODbL 1.0\n"
        "https://www.openstreetmap.org/copyright\n"
    )

# Szélesség szerint rendezve a böngésző csak a közeli sávot vizsgálja.
nearby = output / 'nearby'
nearby.mkdir(exist_ok=True)
with (nearby / 'services.json').open('w', encoding='utf-8') as f:
    groups = {k: sorted(rows.values()) for k, rows in services.items()}
    if not all(groups.values()):
        raise RuntimeError('Hiányos parkoló- vagy mosdóadatok')
    json.dump(dict(updated=updated, source='OpenStreetMap contributors', license='ODbL-1.0',
                   **groups), f, ensure_ascii=False, separators=(',', ':'))
    print('Közeli szolgáltatások', {k: len(v) for k, v in groups.items()})
