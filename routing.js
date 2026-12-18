'use strict';

// Web Worker. Az indulási hely és az útkeresés végig az eszközön marad.
const LIMIT = 1000000; // 100 km deciméterben
const CELL = 500;      // 0,005 fok
const SNAP = 1500;     // Legfeljebb ilyen messze lehet a közút, méterben.

function decode(bytes) {
    const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    const n = header.getUint32(4,true), m = header.getUint32(8,true);
    if (header.getUint32(0) !== 0x46515231 || !n || !m || n > 3000000 || m > 4000000)
        throw Error('Hibás úthálózat');
    let pos = 12;
    function read() {
        let v = 0;
        for (let shift = 0; shift <= 28 && pos < bytes.length; shift += 7) {
            const b = bytes[pos++];
            v += (b & 127) * 2 ** shift;
            if (b < 128) return v;
        }
        throw Error('Hiányos úthálózat');
    }
    const signed = v => (v >>> 1) ^ -(v & 1);
    const x = new Int32Array(n), y = new Int32Array(n);
    const a = new Uint32Array(m), b = new Uint32Array(m), length = new Uint32Array(m);
    const flags = new Uint8Array(m), head = new Int32Array(n).fill(-1);
    const nextA = new Int32Array(m), nextB = new Int32Array(m);
    let lon = 0, lat = 0, edge = 0;
    for (let i = 0; i < n; i++) {
        x[i] = lon += signed(read());
        y[i] = lat += signed(read());
        if (lon < 1500000 || lon > 2400000 || lat < 4500000 || lat > 5000000)
            throw Error('Hibás koordináta');
        for (let left = read(); left; left--, edge++) {
            const code = read(), j = i + signed(code >>> 2);
            const cost = read();
            if (edge >= m || j < 0 || j >= n || i === j || !cost) throw Error('Hibás útszakasz');
            a[edge] = i;
            b[edge] = j;
            length[edge] = cost;
            flags[edge] = code & 3;
            nextA[edge] = head[i];
            head[i] = edge;
            if (!(flags[edge] & 1)) {
                nextB[edge] = head[j];
                head[j] = edge;
            }
        }
    }
    if (edge !== m || pos !== bytes.length) throw Error('Hiányos úthálózat');

    // Csak a közeli útszakaszokat kell végignézni az illesztéshez.
    // Folytonos tömbökbe tesszük az indexet, hogy mobilon se kelljen
    // több százezer kis listát a memóriában tartani.
    const cols = 1801, rows = 1001;
    const cell = (i,j) => (i-3000)*rows + j-9000;
    const offsets = new Uint32Array(cols*rows+1);
    function eachCell(visit) {
        for (let e = 0; e < m; e++) {
            if (flags[e] & 2) continue;
            const u = a[e], v = b[e];
            const left = Math.floor(Math.min(x[u],x[v])/CELL), right = Math.floor(Math.max(x[u],x[v])/CELL);
            const top = Math.floor(Math.min(y[u],y[v])/CELL), bottom = Math.floor(Math.max(y[u],y[v])/CELL);
            for (let i = left; i <= right; i++) {
                for (let j = top; j <= bottom; j++) visit(cell(i,j), e);
            }
        }
    }
    eachCell(k => offsets[k]++);
    for (let k = 1; k < offsets.length; k++) offsets[k] += offsets[k-1];
    const segments = new Uint32Array(offsets[offsets.length-1]);
    eachCell((k,e) => { segments[--offsets[k]] = e; });

    function snap(point) {
        const px = point.lng * 100000, py = point.lat * 100000;
        const scale = 1.11195 * Math.cos(point.lat * Math.PI/180);
        const cx = Math.floor(px/CELL), cy = Math.floor(py/CELL);
        let best = SNAP * SNAP, result = null;
        // Magyarországon egy cella legalább 350 m széles.
        for (let ring = 0; ring <= 5 && (ring-1)*350 <= Math.sqrt(best); ring++) {
            for (let i = -ring; i <= ring; i++) {
                for (let j = -ring; j <= ring; j++) {
                    if (Math.max(Math.abs(i),Math.abs(j)) !== ring) continue;
                    const k = cell(cx+i,cy+j);
                    for (let idx = offsets[k]; idx < offsets[k+1]; idx++) {
                        const e = segments[idx], u = a[e], v = b[e];
                        const dx = (x[v]-x[u])*scale, dy = (y[v]-y[u])*1.11195;
                        const sx = (px-x[u])*scale, sy = (py-y[u])*1.11195;
                        const t = Math.max(0, Math.min(1, (sx*dx+sy*dy)/(dx*dx+dy*dy || 1)));
                        const error = (sx-t*dx)**2 + (sy-t*dy)**2;
                        if (error >= best) continue;
                        best = error;
                        result = {e, offset:Math.round(t*length[e])};
                    }
                }
            }
        }
        return result;
    }

    // Egyetlen Dijkstra-keresés elég az összes célhoz és távolságszűrőhöz.
    function shortest(start, limit, destination) {
        const dist = new Int32Array(n).fill(limit+1);
        let remaining = destination ? 2 : 0;
        const heap = [];
        function offer(node, cost) {
            if (cost >= dist[node]) return;
            dist[node] = cost;
            const value = cost*n + node;
            let i = heap.length;
            while (i > 0) {
                const parent = (i-1) >> 1;
                if (heap[parent] <= value) break;
                heap[i] = heap[parent];
                i = parent;
            }
            heap[i] = value;
        }
        function pop() {
            const first = heap[0], last = heap.pop();
            if (heap.length) {
                let i = 0;
                while (i*2+1 < heap.length) {
                    let child = i*2+1;
                    if (child+1 < heap.length && heap[child+1] < heap[child]) child++;
                    if (heap[child] >= last) break;
                    heap[i] = heap[child];
                    i = child;
                }
                heap[i] = last;
            }
            return first;
        }
        const {e,offset} = start;
        if (!(flags[e] & 1) || offset === 0) offer(a[e], offset);
        offer(b[e], length[e]-offset);
        while (heap.length) {
            const value = pop(), u = value % n, cost = (value-u)/n;
            if (cost !== dist[u]) continue;
            // Egyetlen cél esetén elég az érkezési útszakasz két végpontjáig keresni.
            if (destination && (u === a[destination.e] || u === b[destination.e]) && --remaining === 0) break;
            for (let k = head[u]; k !== -1;) {
                const forward = a[k] === u;
                offer(forward ? b[k] : a[k], cost+length[k]);
                k = forward ? nextA[k] : nextB[k];
            }
        }
        return dist;
    }

    return (origin, points, single = false) => {
        const start = snap(origin);
        if (!start) return null;
        // A 100 km-es keresési korlát a napi terv szakaszaira nem vonatkozik.
        const limit = single ? 10000000 : LIMIT;
        const target = single ? snap(points[0]) : null;
        if (single && !target) return [-1];
        const dist = shortest(start, limit, target);
        return points.map(p => {
            if (!single && (Math.abs(p.lat-origin.lat) > 1 || Math.abs(p.lng-origin.lng) > 1.5)) return -1;
            const end = target || snap(p);
            if (!end) return -1;
            const {e,offset} = end;
            let cost = dist[a[e]] + offset;
            if (!(flags[e] & 1) || offset === length[e])
                cost = Math.min(cost, dist[b[e]] + length[e]-offset);
            if (e === start.e && (!(flags[e] & 1) || offset >= start.offset))
                cost = Math.min(cost, Math.abs(offset-start.offset));
            return cost <= limit ? cost/10 : -1;
        });
    };
}

async function loadRoads() {
    const response = await fetch('./data/roads.bin');
    if (!response.ok) throw Error('Hiányzó úthálózat');
    const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
    return decode(new Uint8Array(await new Response(stream).arrayBuffer()));
}

let network, latest;
self.onmessage = async ({data}) => {
    latest = data.id;
    try {
        network ??= loadRoads();
        const route = await network;
        if (latest !== data.id) return;
        if (data.itinerary) {
            const legs = [];
            for (let i=1; i<data.itinerary.length; i++) {
                if (latest !== data.id) return;
                const end = data.itinerary[i];
                legs.push(route(data.itinerary[i-1],[end],true)?.[0] ?? -1);
                // Átrendezés közben a korábbi kérés eldobható.
                await new Promise(resolve => setTimeout(resolve,0));
            }
            self.postMessage({id:data.id, legs});
            return;
        }
        const meters = route(data.origin, data.points);
        self.postMessage({id:data.id, meters});
    } catch {
        network = null;
        self.postMessage({id:data.id, error:true});
    }
};
