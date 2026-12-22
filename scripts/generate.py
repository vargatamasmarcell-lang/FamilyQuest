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
    key = category(t)
    if not key:
        return
    places[key][f"{kind}:{oid}"] = {
        "type": kind,
        "id": oid,
        "lat": round(lat, 6),
        "lon": round(lon, 6),
        "tags": {k: t[k] for k in ("name", "name:hu", "addr:city", "opening_hours", "indoor", "outdoor", "location", "tourism", "leisure", "outdoor_seating", "indoor_seating") if k in t}
    }

class Handler(osmium.SimpleHandler):
    def node(self, n):
        if category(dict(n.tags)) and n.location.valid():
            add("node", n.id, n.tags,
                n.location.lat, n.location.lon)

    def way(self, w):
        if not category(dict(w.tags)):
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
        if not town and not category(tags):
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
