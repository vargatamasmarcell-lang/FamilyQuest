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
    function shortest(start, limit, ends, previous) {
        const dist = new Int32Array(n).fill(limit+1);
        const remaining = ends && new Set(ends.filter(Boolean).flatMap(({e})=>[a[e],b[e]]));
        const heap = [];
        function offer(node, cost, edge=-1) {
            if (cost >= dist[node]) return;
            dist[node] = cost;
            if (previous) previous[node] = edge;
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
            if (remaining && remaining.delete(u) && !remaining.size) break;
            for (let k = head[u]; k !== -1;) {
                const forward = a[k] === u;
                offer(forward ? b[k] : a[k], cost+length[k], k);
                k = forward ? nextA[k] : nextB[k];
            }
        }
        return dist;
    }

    function position(edge, offset) {
        const t = offset / length[edge], u = a[edge], v = b[edge];
        return [(y[u]+t*(y[v]-y[u]))/1e5, (x[u]+t*(x[v]-x[u]))/1e5];
    }

    return (origin, points, mode = 'search', speeds) => {
        const start = snap(origin);
        if (!start) return null;
        const trace = mode === 'leg';
        const limit = mode === 'search' ? LIMIT : 10000000;
        const ends = points.map(p => {
            if (mode === 'search' && (Math.abs(p.lat-origin.lat)>1 || Math.abs(p.lng-origin.lng)>1.5)) return null;
            return snap(p);
        });
        if (trace && !ends[0]) return [null];
        const previous = trace ? new Int32Array(n).fill(-1) : null;
        const dist = shortest(start, limit, mode==='search' ? null : ends, previous);
        return ends.map(end => {
            if (!end) return -1;
            const {e,offset} = end;
            let u = a[e], cost = dist[u] + offset;
            const alternate = dist[b[e]] + length[e]-offset;
            if ((!(flags[e]&1) || offset===length[e]) && alternate < cost) {
                u = b[e];
                cost = alternate;
            }
            // Azonos útszakaszon a két vetület között közvetlenül is haladhatunk.
            const direct = Math.abs(offset-start.offset);
            if (e===start.e && (!(flags[e]&1) || offset>=start.offset) && direct<=cost) {
                cost = direct;
                u = -1;
            }
            if (cost>limit) return trace ? null : -1;
            if (!trace) return cost/10;

            // Az érkezési ponttól visszakövetjük a ténylegesen bejárt éleket.
            const seconds = (k,dm) => dm * .36 / (speeds?.length===m ? speeds[k] : 45);
            const path = [position(e,offset)];
            let duration = seconds(e,u<0 ? cost : cost-dist[u]);
            while (u>=0) {
                path.push([y[u]/1e5,x[u]/1e5]);
                const edge = previous[u];
                if (edge<0) {
                    duration += seconds(start.e,dist[u]);
                    break;
                }
                duration += seconds(edge,length[edge]);
                u = a[edge]===u ? b[edge] : a[edge];
            }
            path.push(position(start.e,start.offset));
            return {meters:cost/10,seconds:duration,path:path.reverse(),fallback:speeds?.length!==m};
        });
    };
}

async function unpack(name) {
    const response = await fetch('./data/'+name+'.bin');
    if (!response.ok) throw Error('Hiányzó úthálózat');
    const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Az első pont rögzített, a végpont szabad vagy a külön megadott hazatérési pont.
function bestOrder(matrix,count,finish) {
    const stops = Array.from({length:count},(_,i)=>i);
    const cost = (a,b) => matrix[a][b]>=0 ? matrix[a][b] : Infinity;
    const endCost = i => finish===null ? 0 : cost(i,finish);
    const lengthOf = order => order.slice(1).reduce((sum,v,i)=>sum+cost(order[i],v),endCost(order.at(-1)));
    const before = lengthOf(stops);
    let order;
    if (count<=13) {
        // Held–Karp dinamikus programozás az irányfüggő távolságokkal.
        const memo = new Map();
        function solve(i,mask) {
            if (!mask) return {distance:endCost(i)};
            const key = mask*count+i;
            if (memo.has(key)) return memo.get(key);
            const best = {distance:Infinity};
            for (let j=1; j<count; j++) {
                if (!(mask & (1<<j))) continue;
                const d = cost(i,j)+solve(j,mask^(1<<j)).distance;
                if (d<best.distance) Object.assign(best,{next:j,distance:d});
            }
            memo.set(key,best);
            return best;
        }
        let mask = (1<<count)-2;
        order = [0];
        while (mask) {
            const j = solve(order.at(-1),mask).next;
            if (j===undefined) return null;
            order.push(j);
            mask ^= 1<<j;
        }
    } else {
        // Hosszabb listáknál mohó kezdősorrend és szakaszfordítások.
        const left = stops.slice(1);
        order = [0];
        while (left.length) {
            const last = order.at(-1);
            left.sort((a,b)=>cost(last,a)-cost(last,b));
            order.push(left.shift());
        }
        if (before<=lengthOf(order)) order = stops.slice();
        for (let pass=0; pass<10; pass++) {
            let best = lengthOf(order), next = order;
            for (let i=1; i<count-1; i++) for (let j=i+1; j<count; j++) {
                const candidate = [...order.slice(0,i),...order.slice(i,j+1).reverse(),...order.slice(j+1)];
                const distance = lengthOf(candidate);
                if (distance<best) { next = candidate; best = distance; }
            }
            if (next===order) break;
            order = next;
        }
    }
    const after = lengthOf(order);
    if (!Number.isFinite(after)) return null;
    return {order:after<before-.05 ? order : stops,before,after,exact:count<=13};
}

let network, speedData, latest;
self.onmessage = async ({data}) => {
    const {id,itinerary,optimise} = data;
    latest = id;
    try {
        network ??= unpack('roads').then(decode);
        if (itinerary) speedData ??= unpack('speeds').catch(()=>null);
        const route = await network;
        if (latest!==id) return;
        if (optimise) {
            const matrix = [], {points,count,finish} = optimise;
            for (let i=0; i<count; i++) {
                if (latest!==id) return;
                const row = route(points[i],points,'matrix');
                if (!row) return self.postMessage({id,solution:null});
                matrix.push(row);
                await new Promise(resolve=>setTimeout(resolve,0));
            }
            self.postMessage({id,solution:bestOrder(matrix,count,finish)});
        } else if (itinerary) {
            const legs = [], speeds = await speedData;
            for (let i=1; i<itinerary.length; i++) {
                if (latest!==id) return;
                legs.push(route(itinerary[i-1],[itinerary[i]],'leg',speeds)?.[0] ?? null);
                await new Promise(resolve=>setTimeout(resolve,0));
            }
            self.postMessage({id,legs});
        } else {
            self.postMessage({id,meters:route(data.origin,data.points)});
        }
    } catch {
        network = speedData = null;
        self.postMessage({id,error:true});
    }
};
