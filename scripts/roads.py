"""Magyarországi autós úthálózat az OSM-kivonatból, a Kalandkeresőhöz."""
from collections import Counter, defaultdict
from math import cos, hypot, radians
from pathlib import Path
import gzip
import struct
import subprocess
import sys
import tempfile

import osmium

HIGHWAYS = ('motorway,motorway_link,trunk,trunk_link,primary,primary_link,secondary,'
            'secondary_link,tertiary,tertiary_link,unclassified,residential,'
            'living_street,service,road')


def allowed(tags):
    access = next((tags[k] for k in ('motorcar', 'motor_vehicle', 'vehicle', 'access')
                   if k in tags), 'yes')
    return access in ('yes', 'permissive', 'designated', 'public') and tags.get('area') != 'yes'


def direction(tags):
    default = 'yes' if tags.get('junction') == 'roundabout' or tags.get('highway') == 'motorway' else 'no'
    value = tags.get('oneway:motorcar', tags.get('oneway:motor_vehicle', tags.get('oneway', default)))
    if value in ('-1', 'reverse'):
        return -1
    return int(value in ('yes', '1', 'true'))


def typical_speed(tags):
    # Becsült haladási sebesség km/h-ban, lámpákkal és lassításokkal együtt.
    speed = {'motorway': 105, 'trunk': 80, 'primary': 65, 'secondary': 55,
             'tertiary': 45, 'residential': 25, 'service': 15, 'living_street': 12,
             'motorway_link': 45, 'trunk_link': 40}.get(tags['highway'], 35)
    limit = tags.get('maxspeed', '')
    if limit.isdecimal() and len(limit) <= 3 and int(limit) > 0:
        speed = min(speed, max(1, round(int(limit) * 0.8)))
    return speed


class Roads(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.blocked = set()
        self.ways = []
        self.uses = Counter()
        self.coords = {}

    def node(self, node):
        if node.tags.get('barrier') and (not allowed(node.tags) or
                node.tags.get('barrier') in ('bollard', 'block', 'cycle_barrier', 'bus_trap', 'wall')):
            self.blocked.add(node.id)

    def way(self, way):
        tags = dict(way.tags)
        if not allowed(tags) or tags.get('service') in ('driveway', 'parking_aisle', 'emergency_access'):
            return
        ids = []
        for n in way.nodes:
            if not n.location.valid() or n.ref in self.blocked:
                ids.append(None)
                continue
            self.coords[n.ref] = (round(n.lon * 100000), round(n.lat * 100000))
            ids.append(n.ref)
        mode = direction(tags)
        if mode < 0:
            ids.reverse()
        # Autópályán és felhajtón ne válasszunk parkolási pontot.
        flags = abs(mode) | (2 if tags['highway'] in ('motorway', 'motorway_link', 'trunk_link') else 0)
        self.uses.update(ids)
        self.ways.append((ids, flags | (typical_speed(tags) << 2)))

    def segments(self):
        for ids, flags in self.ways:
            path = []
            for node in ids:
                if node is None:
                    yield from simplify(path, flags, self.coords)
                    path = []
                    continue
                path.append(node)
                if self.uses[node] > 1:
                    yield from simplify(path, flags, self.coords)
                    path = [node]
            yield from simplify(path, flags, self.coords)


def simplify(path, flags, coords):
    """Csak a keresztutcák közötti geometriát egyszerűsítjük, az úthosszt megőrizzük."""
    if len(path) < 2:
        return
    lengths = [0.]
    for a, b in zip(path, path[1:]):
        x, y = coords[a]
        u, v = coords[b]
        lengths.append(lengths[-1] + 1.11195 * hypot((u-x)*cos(radians((v+y)/200000)), v-y))
    stack = [(0, len(path)-1)]
    while stack:
        i, j = stack.pop()
        x, y = coords[path[i]]
        u, v = coords[path[j]]
        length = lengths[j] - lengths[i]
        if j > i+1:
            if length > 400 or path[i] == path[j]:
                mid = (i+j)//2
            else:
                # Legfeljebb kb. 10 m eltérés az eredeti vonaltól.
                dx, dy = (u-x)*.76, (v-y)*1.112
                maximum, mid = 100, None
                for k in range(i+1, j):
                    a, b = coords[path[k]]
                    px, py = (a-x)*.76, (b-y)*1.112
                    t = min(1, max(0, (px*dx+py*dy)/(dx*dx+dy*dy or 1)))
                    error = (px-t*dx)**2 + (py-t*dy)**2
                    if error > maximum:
                        maximum, mid = error, k
            if mid is not None:
                stack.extend([(i, mid), (mid, j)])
                continue
        if path[i] != path[j]:
            yield path[i], path[j], max(1, round(length*10)), flags


def network(roads):
    # A különálló, elzárt útdarabokra ne illesszünk érkezési pontot.
    parent = {}

    def root(a):
        parent.setdefault(a, -1)
        while parent[a] >= 0:
            if parent[parent[a]] >= 0:
                parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    outgoing = defaultdict(list)
    for a, b, cost, flags in roads.segments():
        outgoing[a].append((b, cost, flags))
        x, y = root(a), root(b)
        if x != y:
            if parent[x] > parent[y]:
                x, y = y, x
            parent[x] += parent[y]
            parent[y] = x
    main = min(parent, key=parent.get)
    nodes = [i for i in parent if root(i) == main]
    nodes.sort(key=lambda i: (roads.coords[i][0]//1000, roads.coords[i][1], roads.coords[i][0]))
    return nodes, outgoing


def encode(nodes, outgoing, coords, speeds=None):
    # FQR1 fejléc, majd előjelváltott koordinátakülönbségek és éllisták.
    ids = {node: i for i, node in enumerate(nodes)}
    count = sum(len(outgoing.get(n, ())) for n in nodes)
    buf = bytearray(struct.pack('<4sII', b'FQR1', len(nodes), count))

    def put(value):
        while value >= 128:
            buf.append(128 | (value & 127))
            value >>= 7
        buf.append(value)

    def signed(value):
        return 2*value if value >= 0 else -2*value-1

    x = y = 0
    for i, node in enumerate(nodes):
        u, v = coords[node]
        put(signed(u-x))
        put(signed(v-y))
        x, y = u, v
        edges = outgoing.get(node, ())
        put(len(edges))
        for dest, length, flags in edges:
            put(4*signed(ids[dest]-i) + (flags & 3))
            if speeds is not None:
                speeds.append(flags >> 2)
            put(length)
    print(len(nodes), 'csomópont,', count, 'útszakasz')
    return gzip.compress(buf, compresslevel=5, mtime=0)


if __name__ == '__main__':
    roads = Roads()
    with tempfile.TemporaryDirectory() as tmp:
        ways = Path(tmp) / 'ways.osm.pbf'
        subprocess.run(['osmium', 'tags-filter', sys.argv[1], 'w/highway=' + HIGHWAYS,
                        '-o', str(ways)], check=True)
        roads.apply_file(str(ways), locations=True)
    nodes, outgoing = network(roads)
    if len(nodes) < 100000:
        raise RuntimeError('Hiányos úthálózat')
    speeds = bytearray()
    output = Path(sys.argv[2])
    (output / 'roads.bin').write_bytes(encode(nodes, outgoing, roads.coords, speeds))
    (output / 'speeds.bin').write_bytes(gzip.compress(speeds, mtime=0))
