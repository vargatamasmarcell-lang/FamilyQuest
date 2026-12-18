'use strict';

(() => {
    const scale = [
        [0, '0', '#b6bfc4'], [1, '1–2', '#b9e6aa'], [3, '3–5', '#77cd89'],
        [6, '6–10', '#339c69'], [11, '11+', '#106046']
    ];
    const level = count => scale.filter(([min]) => count >= min).at(-1);
    const frame = $('map-frame');
    const toggle = $('county-toggle');
    const dialog = $('county-detail');
    const fullName = r => r.id === 'HU-BU' ? 'Budapest' : r.name + ' vármegye';
    const describe = r => fullName(r) + ' · ' + r.visits.length + ' egyedi hely';
    let pending, regions, lastPlaces, ranking, overlay, active = false;
    let previousChart;

    // A GeoJSON sorrendje [hosszúság, szélesség]. A külső gyűrű belsejéből
    // kivonjuk a lyukakat, ezért Budapest nem tartozik Pest vármegyéhez.
    // Századfokos szélességi sávok. Pontonként csak az adott sávot
    // metsző éleket vizsgáljuk, a teljes felbontás megtartásával.
    const band = lat => Math.floor(lat*100);
    function edgeIndex(ring) {
        const bands = new Map();
        for (let i=1; i<ring.length; i++) {
            const [a,b] = ring[i-1], [c,d] = ring[i];
            if (b === d) continue;
            const edge = [a,b,c,d];
            for (let j=band(Math.min(b,d)); j<=band(Math.max(b,d)); j++) {
                if (!bands.has(j)) bands.set(j,[]);
                bands.get(j).push(edge);
            }
        }
        return bands;
    }

    function inRing(x, y, bands) {
        let inside = false;
        for (const [a,b,c,d] of bands.get(band(y)) || []) {
            if ((b > y) !== (d > y) && x < (c-a)*(y-b)/(d-b)+a) inside = !inside;
        }
        return inside;
    }

    function locate({lng:x, lat:y}) {
        return regions.find(r => x >= r.west && x <= r.east && y >= r.south && y <= r.north &&
            r.index.some(poly => inRing(x,y,poly[0]) &&
                !poly.slice(1).some(hole => inRing(x,y,hole))));
    }

    function readRegion(feature) {
        const {id,geometry,properties:{name,label}} = feature;
        const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
        const region = {id,name,label,feature,polygons,west:180,east:-180,south:90,north:-90};
        for (const [outer] of polygons) {
            for (const [x,y] of outer) {
                region.west = Math.min(region.west,x);
                region.east = Math.max(region.east,x);
                region.south = Math.min(region.south,y);
                region.north = Math.max(region.north,y);
            }
        }
        region.index = polygons.map(poly => poly.map(edgeIndex));
        return region;
    }

    function loadRegions() {
        if (regions) return Promise.resolve();
        if (pending) return pending;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(),20000);
        pending = fetch('./geo/counties.geojson',{signal:controller.signal})
            .then(r => {
                if (!r.ok) throw Error('GeoJSON ' + r.status);
                return r.json();
            })
            .then(data => {
                if (data.features.length !== 20 || !data.features.some(f => f.id === 'HU-BU')) {
                    throw Error('Hiányos vármegyehatárok');
                }
                regions = data.features.map(readRegion);
            })
            .finally(() => { clearTimeout(timer); pending = null; });
        return pending;
    }

    // A mentéseket nem módosítjuk. Az OSM-helyek saját azonosítóval rendelkeznek.
    // Azonos nevű kézi mentést 50 méteren belül ugyanahhoz a helyhez társítunk.
    function summarize() {
        if (lastPlaces === places) return;
        const byName = new Map();
        for (const r of regions) r.visits = [];
        const isOsm = p => p.id.startsWith('osm:');
        const visited = places.filter(p => p.status === 'visited' && !p.demo);
        visited.sort((a,b) => Number(isOsm(b)) - Number(isOsm(a)));
        for (const p of visited) {
            const r = locate(p);
            if (!r) continue;
            const key = r.id + ':' + normalize(p.name);
            const candidates = byName.get(key) || [];
            const duplicate = !isOsm(p) && candidates.find(v => {
                const north = (v.lat-p.lat)*111195;
                const east = (v.lng-p.lng)*111195*Math.cos(p.lat*Math.PI/180);
                return north*north + east*east <= 2500;
            });
            if (duplicate) {
                if (p.date > duplicate.date) duplicate.date = p.date;
                duplicate.favorite ||= p.favorite;
                continue;
            }
            const visit = {id:p.id,name:p.name,lat:p.lat,lng:p.lng,category:p.category,
                date:p.date,favorite:p.favorite};
            r.visits.push(visit);
            candidates.push(visit);
            byName.set(key,candidates);
        }
        ranking = [...regions].sort((a,b) => b.visits.length - a.visits.length ||
            a.name.localeCompare(b.name,'hu'));
        ranking.forEach((r,i) => {
            r.rank = !r.visits.length ? null : i && ranking[i-1].visits.length === r.visits.length ?
                ranking[i-1].rank : i+1;
        });
        lastPlaces = places;
        if (overlay) overlay.eachLayer(refreshShape);
    }

    function legend(element) {
        element.setAttribute('aria-label','Meglátogatott helyek száma');
        for (const [,label,color] of scale) {
            const item = el('span','',label);
            item.style.setProperty('--swatch',color);
            element.append(item);
        }
    }
    legend($('county-key'));
    legend($('chart-key'));

    function activate(node,r) {
        node.setAttribute('role','button');
        node.setAttribute('tabindex','0');
        node.setAttribute('aria-haspopup','dialog');
        node.setAttribute('data-code',r.id);
        node.addEventListener('keydown',e => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                details(r);
            }
        });
    }

    function refreshShape(shape) {
        const r = shape.region;
        const node = shape.getElement();
        shape.setStyle({fillColor:level(r.visits.length)[2]});
        if (node) node.setAttribute('aria-label',describe(r));
    }

    function makeOverlay() {
        const group = L.featureGroup();
        for (const r of regions) {
            const shape = L.GeoJSON.geometryToLayer(r.feature, {
                className:'county-polygon', bubblingMouseEvents:false, smoothFactor:0.6,
                weight:1.4,color:'#335b50',opacity:.8,fillOpacity:.62,fillRule:'evenodd'
            });
            shape.region = r;
            shape.on('add', () => {
                activate(shape.getElement(),r);
                refreshShape(shape);
            });
            shape.on('click',() => { if (!picking) details(r); });
            if (!L.Browser.touch) shape.bindTooltip(() => el('span','',describe(r)),{sticky:true});
            group.addLayer(shape);
        }
        return group;
    }

    function syncLayer() {
        const enabled = active && !picking;
        if (enabled && !map.hasLayer(overlay)) overlay.addTo(map);
        if (!enabled && overlay && map.hasLayer(overlay)) overlay.remove();
        frame.classList.toggle('county-overview', enabled && map.getZoom() < 10);
        $('county-key').hidden = $('county-help').hidden = !enabled;
        $('county-help').textContent = map.getZoom() < 10 ?
            'A színek az összes meglátogatott helyedet mutatják. Koppints egy területre, vagy nagyíts a helyszínekhez.' :
            'Koppints a területre a helyi statisztikákért, vagy a jelölőre a helyszínhez.';
        for (const button of [toggle,$('county-switch')]) {
            button.setAttribute('aria-pressed',String(enabled));
            button.disabled = picking;
        }
    }

    function setLayer(on) {
        if (picking || !map) return;
        active = on;
        if (on && !overlay) overlay = makeOverlay();
        map.fire('dismissplace');
        syncLayer();
    }

    function focusMap(region) {
        if (!map) return;
        if (dialog.open) dialog.close();
        if (view !== 'home' && view !== 'map') setView('map');
        map.invalidateSize({animate:false});
        setLayer(true);
        const bounds = region ? [[region.south,region.west],[region.north,region.east]] : overlay.getBounds();
        map.fitBounds(bounds,{paddingTopLeft:[14,64],paddingBottomRight:[14,64],animate:false});
        if (!frame.classList.contains('expanded')) frame.scrollIntoView({block:'center'});
    }

    function details(r) {
        $('county-title').textContent = fullName(r);
        const root = $('county-local');
        const visits = r.visits;
        const counts = new Map();
        for (const p of visits) counts.set(p.category,(counts.get(p.category) || 0)+1);
        const grid = el('div','local-grid');
        for (const [num,label] of [[visits.length,'Egyedi hely'],[counts.size,'Kategória'],
            [visits.filter(p => p.favorite).length,'Kedvenc']]) {
            const cell = el('div');
            cell.append(el('strong','',num),el('small','muted',label));
            grid.append(cell);
        }
        root.replaceChildren(grid);
        if (visits.length) {
            root.append(el('p','local-rank',r.rank + '. hely a vármegyei ranglistán'));
            for (const [category,n] of [...counts].sort((a,b) => b[1]-a[1])) {
                const line = el('div','local-count');
                line.append(categoryLabel(category,C[category][1]),el('strong','',n));
                root.append(line);
            }
            root.append(el('h3','section-title','Legutóbb meglátogatott helyek'));
            for (const p of [...visits].sort((a,b) => b.date.localeCompare(a.date)).slice(0,3)) {
                const row = el('button','recent-visit');
                row.append(el('span','',p.name),el('small','muted',p.date || 'Részletek'));
                row.onclick = () => { dialog.close(); openDetail(p.id); };
                root.append(row);
            }
        } else {
            root.append(el('p','muted','Itt még nincs meglátogatott helyed. Az első látogatás után a terület zöldre vált.'));
        }
        $('county-zoom').onclick = () => focusMap(r);
        if (!dialog.open) dialog.showModal();
        dialog.scrollTop = 0;
    }

    const svgNS = 'http://www.w3.org/2000/svg';
    const project = ([x,y]) => [(x-16)*100,(48.7-y)*147];
    function makeChart() {
        const svg = $('country-shape');
        for (const r of regions) {
            const path = document.createElementNS(svgNS,'path');
            const rings = r.polygons.flat().map(ring => {
                const pixels = ring.map(point => project(point));
                // Csak az áttekintő ábrát egyszerűsítjük, a besoroláshoz a teljes határ kell.
                const points = window.L ? L.LineUtil.simplify(pixels.map(([x,y]) => L.point(x,y)),.45)
                    .map(p => [p.x,p.y]) : pixels;
                return 'M' + points.map(([x,y]) => x.toFixed(1)+','+y.toFixed(1)).join('L') + 'Z';
            });
            path.setAttribute('d',rings.join(''));
            path.setAttribute('fill-rule','evenodd');
            path.append(document.createElementNS(svgNS,'title'));
            activate(path,r);
            path.onclick = () => details(r);
            svg.append(path);
            r.path = path;
            const text = document.createElementNS(svgNS,'text');
            const [x,y] = project(r.label);
            text.setAttribute('x',x);
            text.setAttribute('y',y);
            text.setAttribute('aria-hidden','true');
            svg.append(text);
            r.text = text;
        }
    }

    function renderRanking() {
        const expanded = $('more-counties').getAttribute('aria-expanded') === 'true';
        const ranks = $('county-ranks');
        ranks.replaceChildren();
        for (const r of ranking.slice(0,expanded ? 20 : 5)) {
            const row = el('button','county-row');
            row.dataset.code = r.id;
            row.classList.toggle('high',r.visits.length >= 6);
            row.setAttribute('aria-haspopup','dialog');
            row.style.setProperty('--swatch',level(r.visits.length)[2]);
            row.append(el('span','rank-num',r.rank ? r.rank + '.' : '–'),el('span','',r.name),
                el('strong','',r.visits.length),mapIcon('down'));
            row.onclick = () => details(r);
            ranks.append(row);
        }
        $('more-counties').textContent = expanded ? 'Kevesebb' : 'Mind a 20 terület';
    }

    function totals(areas) {
        const explored = areas.filter(r => r.visits.length).length;
        const total = areas.reduce((sum,r) => sum+r.visits.length,0);
        return {explored, total, percent:explored * 5};
    }

    function renderJourney(areas) {
        const {explored, total, percent} = totals(areas);
        $('journey-percent').textContent = percent + '%';
        $('journey-arc').setAttribute('stroke-dasharray',percent + ' 100');
        $('journey-areas').textContent = explored + ' / 20 terület';
        $('journey-places').textContent = total + ' egyedi hely';
        const visits = $('mini-visits');
        visits.replaceChildren();
        for (const r of areas) {
            if (!r.visits.length) continue;
            const shape = document.createElementNS(svgNS,'use');
            shape.setAttribute('href','geo/mini.svg#' + r.id);
            shape.setAttribute('fill',level(r.visits.length)[2]);
            visits.append(shape);
        }
    }

    function renderStats() {
        $('county-status').replaceChildren();
        $('county-data').hidden = false;
        if (previousChart === places) return;
        if (!regions[0].path) makeChart();
        const {explored, total, percent} = totals(regions);
        const ring = el('strong','country-ring',percent+'%');
        ring.style.setProperty('--progress',percent+'%');
        const headline = el('div');
        headline.append(el('strong','',explored+' / 20 terület'),el('span','muted',total+' egyedi hely'));
        $('country-total').replaceChildren(ring,headline);
        for (const r of regions) {
            const count = r.visits.length;
            r.path.setAttribute('fill',level(count)[2]);
            r.path.setAttribute('aria-label',describe(r));
            r.path.firstChild.textContent = describe(r);
            r.text.textContent = count || '';
            r.text.setAttribute('fill',count >= 6 ? '#fff' : '#102f25');
        }
        renderRanking();
        const badges = $('county-badges');
        badges.replaceChildren();
        for (const [title,goal,value,unit,icon] of [
            ['Útnak indultunk',1,explored,'terület','pin'],
            ['Országjárók',5,explored,'terület','fit'],
            ['Helyismeret',11,ranking[0].visits.length,'hely egy területen','castle'],
            ['Magyarország felfedezői',20,explored,'terület','favorites']
        ]) {
            const unlocked = value >= goal;
            const badge = el('div','county-badge '+(unlocked ? 'earned' : 'locked'));
            const body = el('div');
            body.append(el('strong','',title),el('small','muted',
                (unlocked ? 'Feloldva · ' : Math.min(value,goal)+' / ')+goal+' '+unit));
            badge.append(mapIcon(icon),body);
            badges.append(badge);
        }
        previousChart = places;
    }

    async function ready() {
        try {
            await loadRegions();
        } catch {
            if (view === 'stats') {
                const retry = el('button','subtle','Újrapróbálás');
                retry.onclick = renderCounties;
                $('county-status').replaceChildren('A vármegyehatárok nem érhetők el. ',retry);
            } else if (view === 'home') {
                $('journey-percent').textContent = '–';
                $('journey-arc').setAttribute('stroke-dasharray','0 100');
                $('mini-visits').replaceChildren();
                $('journey-areas').textContent = 'Nincs adat';
                $('journey-places').textContent = 'Újrapróbálás';
            } else notify('A vármegyehatárok nem töltődtek be. Próbáld újra később.');
            return false;
        }
        summarize();
        return true;
    }

    showCountyForPlace = async (container,p) => {
        const row = el('div','detail-row');
        row.hidden = true;
        container.append(row);
        try {
            await loadRegions();
            const r = locate(p);
            if (r) {
                row.hidden = false;
                row.append(el('div','muted','Terület'),el('div','detail-notes',fullName(r)));
            } else row.remove();
        } catch { row.remove(); }
    };

    renderCounties = async () => {
        show('hungary',view === 'stats');
        show('journey',view === 'home');
        if (lastPlaces !== places) {
            lastPlaces = previousChart = undefined;
        }
        // Látogatások nélkül elég a kis SVG, a teljes határfájlt később kérjük le.
        if (view === 'home' && !active && !places.some(p => p.status === 'visited' && !p.demo)) {
            renderJourney([]);
            return;
        }
        if (view !== 'stats' && view !== 'home' && !active) return;
        if (!await ready()) return;
        if (view === 'stats') renderStats();
        if (view === 'home') renderJourney(regions);
    };
    $('more-counties').onclick = () => {
        const more = $('more-counties');
        more.setAttribute('aria-expanded',String(more.getAttribute('aria-expanded') !== 'true'));
        renderRanking();
    };
    $('journey-open').onclick = $('county-stats-link').onclick = () => {
        setView('stats');
        $('hungary').scrollIntoView({block:'start'});
    };
    $('open-counties').prepend(mapIcon('fit'));
    $('open-counties').disabled = !map;
    $('open-counties').onclick = async () => { if (await ready()) focusMap(); };
    if (map) {
        map.on('zoomend',syncLayer);
        map.on('pickingchange',syncLayer);
        $('county-switch').onclick = toggle.onclick = async () => {
            if (active) return setLayer(false);
            if (toggle.disabled) return;
            toggle.disabled = $('county-switch').disabled = true;
            const ok = await ready();
            syncLayer();
            if (ok) setLayer(true);
        };
        syncLayer();
    } else {
        $('county-switch').disabled = true;
    }
    renderCounties();
})();
