'use strict';
(function () {
    const keys = ['zoo','castle','food','park','play','water','museum'];
    const cache = new Map();
    const pending = new Map();
    const scope = $('scope');
    const input = $('search');
    const menu = $('suggestions');
    const info = $('result-info');
    let revision = 0;
    let dataset = [];
    const family = facilities.filters($('map-family'),()=>drawDiscovery());
    let failures = [];
    let index = null;
    let visible = [];
    let options = [];
    let focused = -1;
    let searching = false;
    const onMap = () => view === 'map' || view === 'home';

    function parsePlaces(data, key) {
        if (!Array.isArray(data?.elements) || !data.elements.length) {
            throw new Error('Üres vagy hibás adatfájl');
        }
        const items = new Map();
        for (const o of data.elements) {
            const lat = o?.lat ?? o?.center?.lat;
            const lng = o?.lon ?? o?.center?.lon;
            if (!Number.isFinite(lat) || Math.abs(lat) > 90 ||
                !Number.isFinite(lng) || Math.abs(lng) > 180 ||
                !['node', 'way', 'relation'].includes(o.type) ||
                !Number.isSafeInteger(o.id)) continue;

            const id = 'osm:' + o.type + ':' + o.id;
            const t = o.tags || {};
            items.set(id, {
                id, lat, lng, category: key,
                name: String(t['name:hu'] || t.name || C[key][1]).slice(0, 120),
                city: String(t['addr:city'] || o.city || ''),
                tags: t, setting: tripSetting(key,t),
                hours: String(t.opening_hours || ''),
                url: 'https://www.openstreetmap.org/' + o.type + '/' + o.id
            });
        }
        if (!items.size) throw new Error('Nincs érvényes helyadat');
        for (const p of items.values()) p.searchText = normalize(p.name + ' ' + p.city);
        return [...items.values()];
    }

    // Ugyanaz az adatlap kerül a térkép mellé vagy keskeny képernyőn az alsó panelre.
    const panel = $('map-place');
    const sheet = $('place-sheet');
    const dashboard = $('dashboard');
    const frame = $('map-frame');
    const wide = matchMedia('(min-width:1050px)');
    const sideSheet = matchMedia('(min-width:880px), (min-width:640px) and (max-height:500px)');
    let activePoint, highlight;

    function closePlace() {
        if (!activePoint) return;
        activePoint = null;
        highlight?.remove();
        highlight = null;
        dashboard.classList.remove('has-place');
        if (sheet.open) sheet.close();
        panel.remove();
        panel.replaceChildren();
        map.invalidateSize({animate:false});
    }

    function positionPlace() {
        if (!activePoint) return;
        const dock = wide.matches && !frame.classList.contains('expanded');
        dashboard.classList.toggle('has-place',dock);
        if (dock) {
            if (sheet.open) sheet.close();
            dashboard.append(panel);
        } else {
            sheet.append(panel);
            if (!sheet.open) sheet.showModal();
            sheet.scrollTop = 0;
        }
        map.invalidateSize({animate:false});
        const side = !dock && sideSheet.matches;
        if (!frame.classList.contains('expanded')) {
            if (dock || side) frame.scrollIntoView({block:'center',behavior:'instant'});
            else frame.scrollIntoView({block:'start',behavior:'instant'});
        }
        const rect = frame.getBoundingClientRect();
        const bounds = sheet.getBoundingClientRect();
        const right = side ? Math.max(0,rect.right - bounds.left) : 0;
        const bottom = !dock && !side ? Math.max(0,rect.bottom - bounds.top) : 0;
        const point = map.latLngToContainerPoint(activePoint);
        // A kijelölt jelölő maradjon a vezérlők alatt, az adatlap fölött.
        const width = rect.width - right, height = rect.height - bottom;
        const target = L.point(width / 2, Math.min(height - 16,height / 2 + 38));
        if (point.x < 52 || point.x > width - 52 || point.y < 103 || point.y > height - 46) {
            map.panBy(point.subtract(target),{animate:false});
        }
        $('place-close').focus({preventScroll:true});
    }

    function displayPlace(point, header, ...body) {
        activePoint = point;
        const close = el('button','icon-button');
        close.id = 'place-close';
        close.setAttribute('aria-label','Helyadatlap bezárása');
        close.append(mapIcon('close'));
        close.onclick = () => {
            closePlace();
            $('map').focus({preventScroll:true});
        };
        header.append(close);
        panel.replaceChildren(header,...body);
        positionPlace();
    }

    function showPlace(p) {
        highlight?.remove();
        const header = el('div','place-heading');
        const label = el('div','place-label');
        const name = el('h2','',p.name);
        name.id = 'map-place-name';
        const subtitle = el('div','place-town');
        const category = C[p.category][1];
        subtitle.append(mapIcon('pin'), [p.city, p.name === category ? '' : category].filter(Boolean).join(' · ')
            || [p.lat.toFixed(5),p.lng.toFixed(5)].join(', '));
        label.append(name,subtitle);
        header.append(categoryIcon(p.category,'place-badge'),label);

        const status = el('div','place-state',p.url ? 'Még nem mentett hely' :
            p.status === 'planned' ? 'Bakancslistán' : 'Meglátogattuk');
        if (!p.url) {
            status.prepend(mapIcon(p.status === 'planned' ? 'flag' : 'check'));
            if (p.date) status.append(' · ' + p.date);
            if (p.rating) status.append(' · ★ ' + p.rating + '/5');
        }
        const actions = el('div','place-actions');
        const content = [status,actions,facilities.button(p)];
        if (p.url) {
            for (const [value,icon,text] of [
                ['planned','flag','Bakancslistára'], ['visited','check','Meglátogattuk']
            ]) {
                const b = el('button','discovery-save');
                b.append(mapIcon(icon),text);
                b.onclick = () => {
                    closePlace();
                    if (places.some(x => x.id === p.id)) return openDetail(p.id);
                    resetPick();
                    openEditor({...p, status:value, date:value === 'visited' ? today() : '', notes:''});
                    editing = p.id;
                };
                actions.append(b);
            }
        } else {
            const details = el('button','primary','Részletek');
            details.onclick = () => openDetail(p.id);
            actions.append(details);
        }
        if (p.hours) {
            const hours = el('div','place-hours');
            hours.append(el('strong','','Nyitvatartás (OSM)'),el('div','',p.hours));
            content.push(hours);
        }
        content.push(el('h3','','Útvonaltervezés'),directionsFor(p),destinationTools(p));
        if (p.url) {
            const link = el('a','place-source','OpenStreetMap adatlap');
            link.href = p.url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.append(mapIcon('external'));
            content.push(link);
        }
        highlight = pointMarker(p,true).addTo(map);
        displayPlace(p,header,...content);
    }

    sheet.addEventListener('cancel', e => { e.preventDefault(); closePlace(); });
    sheet.addEventListener('click', e => {
        if (e.target !== sheet) return;
        const r = sheet.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
            closePlace();
    });
    document.addEventListener('keydown', e => {
        if (activePoint && e.key === 'Escape' && !document.querySelector('dialog[open]') && $('map-styles').hidden) {
            closePlace();
            $('map').focus({preventScroll:true});
        }
    });
    wide.addEventListener('change', positionPlace);
    sideSheet.addEventListener('change', positionPlace);

    // A párhuzamos keresés és statisztika ugyanarra a letöltésre várhat.
    function getCategory(key) {
        const entry = cache.get(key);
        if (entry && Date.now() - entry.time < 3600000) return Promise.resolve(entry.items);
        if (pending.has(key)) return pending.get(key);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 30000);
        const request = fetch('./data/' + key + '.json', {signal: controller.signal})
            .then(response => {
                if (!response.ok) throw new Error('HTTP ' + response.status);
                return response.json();
            })
            .then(data => {
                const items = parsePlaces(data, key);
                cache.set(key, {time: Date.now(), items});
                return items;
            })
            .finally(() => {
                clearTimeout(timer);
                pending.delete(key);
            });
        pending.set(key, request);
        return request;
    }

    // Az OSM-azonosító az elsődleges. Régi kézi mentést csak név és közelség
    // alapján párosítunk, egy mentés legfeljebb egy helyet fedhet le.
    function linkedPlaces(items) {
        const saved = new Map(places.filter(p => !p.demo && (view !== 'stats' || p.status === 'visited')).map(p => [p.id, p]));
        const linked = new Map();
        if (!saved.size) return linked;
        const manual = [...saved.values()].some(p => !p.id.startsWith('osm:'));
        const byName = new Map();
        for (const p of items) {
            if (saved.has(p.id)) {
                linked.set(p.id, saved.get(p.id));
            } else if (manual && p.name !== C[p.category][1]) {
                const key = p.category + ':' + normalize(p.name);
                if (!byName.has(key)) byName.set(key, []);
                byName.get(key).push(p);
            }
        }
        for (const p of saved.values()) {
            if (p.id.startsWith('osm:')) continue;
            const candidates = byName.get(p.category + ':' + normalize(p.name)) || [];
            let best, distance = 100;
            for (const other of candidates) {
                const delta = straightLineDistance(p, other);
                if (delta < distance) {
                    distance = delta;
                    best = other;
                }
            }
            if (best && !linked.has(best.id)) linked.set(best.id, p);
        }
        return linked;
    }

    function showRatios(groups) {
        const root = $('ratios');
        root.replaceChildren();
        const linked = linkedPlaces(groups.flatMap(g => g.value || []));
        groups.forEach((group, i) => {
            const key = keys[i];
            const [, label, color] = C[key];
            const row = el('div', 'ratio');
            row.dataset.key = key;
            row.append(categoryLabel(key,label));
            if (group.status === 'fulfilled') {
                const total = group.value.length;
                const count = group.value.filter(p => linked.get(p.id)?.status === 'visited').length;
                const percent = 100 * count / total;
                const value = percent.toLocaleString('hu-HU', {maximumFractionDigits: 2});
                const track = el('div', 'track');
                const bar = el('div', 'bar');
                bar.style.width = percent + '%';
                if (count) bar.style.minWidth = '3px';
                bar.style.background = color;
                track.append(bar);
                row.append(el('strong', '', count + ' / ' + total + ' · ' + value + '%'), track);
            } else {
                const retry = el('button', 'subtle', 'Újrapróbálás');
                retry.onclick = drawDiscovery;
                row.append(retry);
            }
            root.append(row);
        });
    }

    function pointMarker(p, active = false) {
        const [,,color] = C[p.category];
        const pin = el('div', 'pin' + (p.status === 'planned' ? ' planned' : ''));
        pin.style.setProperty('--pin',color);
        pin.append(mapIcon(p.category));
        const icon = L.divIcon({
            className: 'custom-pin' + (p.url ? ' unsaved' : '') + (active ? ' selected-pin' : ''),
            html: pin, iconSize:[34,34], iconAnchor:[17,34]
        });
        if (active) return L.marker(p,{icon, interactive:false, keyboard:false, zIndexOffset:2000});
        return L.marker(p, {icon, title:p.name}).on('click', () => showPlace(p));
    }

    function clusterMarker(feature) {
        const {point_count: count, cluster_id: id} = feature.properties;
        const [lng, lat] = feature.geometry.coordinates;
        const size = count >= 1000 ? 50 : count >= 100 ? 44 : 38;
        const icon = L.divIcon({
            className:'cluster', html:el('span','',String(count)), iconSize:[size,size]
        });
        return L.marker([lat,lng], {icon, title:count + ' hely'}).on('click', () => {
            closePlace();
            const zoom = index.getClusterExpansionZoom(id);
            if (zoom <= map.getMaxZoom() && zoom > map.getZoom()) {
                map.setView([lat,lng], zoom);
                return;
            }
            // Azonos koordinátákon is minden adatlap elérhető marad.
            const list = el('div','cluster-list');
            for (const f of index.getLeaves(id, Infinity)) {
                const place = f.properties;
                const item = categoryLabel(place.category, place.name, 'button');
                item.onclick = () => showPlace(place);
                list.append(item);
            }
            const header = el('div','place-heading');
            const title = el('h2','',count + ' hely ezen a ponton');
            title.id = 'map-place-name';
            header.append(mapIcon('layers'),title);
            displayPlace({lat,lng},header,list);
        });
    }

    function paint() {
        markers.clearLayers();
        if (!index || !onMap() || picking) return;
        const bounds = map.getBounds().pad(0.15);
        const box = [bounds.getWest(),bounds.getSouth(),bounds.getEast(),bounds.getNorth()];
        for (const f of index.getClusters(box, Math.floor(map.getZoom()))) {
            const marker = f.properties.cluster ? clusterMarker(f) : pointMarker(f.properties);
            markers.addLayer(marker);
        }
    }

    function updateMap() {
        const local = scope.value === 'local';
        const bounds = map.getBounds();
        visible = local ? dataset.filter(p=>bounds.contains(p)) : dataset;
        family.report(visible.length);
        const points = visible.map(p => ({
            type: 'Feature', properties: p, geometry: {type:'Point', coordinates:[p.lng,p.lat]}
        }));
        index = new Supercluster({radius:124, maxZoom:map.getMaxZoom()}).load(points);
        paint();
        const summary = visible.length.toLocaleString('hu-HU') + ' hely';
        info.textContent = failures.length ? summary + ' · Nem elérhető: ' + failures.join(', ')
            : picking ? 'Koppints a kívánt helyre.'
            : family.active && !visible.length ? '0 hely · Próbálj kevesebb feltételt a családbarát szűrőknél.'
            : summary + (visible.length > 1 ? ' · A számokra koppintva nagyíthatsz.' : '');
        show('retry', !!failures.length);
        suggest();
    }

    function hideMenu() {
        options = [];
        focused = -1;
        input.setAttribute('aria-expanded','false');
        input.removeAttribute('aria-activedescendant');
        show('suggestions', false);
    }

    function choose(p) {
        hideMenu();
        input.blur();
        map.setView([p.lat,p.lng], Math.max(map.getZoom(),16), {animate:false});
        showPlace(p);
    }

    function suggest() {
        hideMenu();
        if (!onMap() || !query || document.activeElement !== input || picking) return;
        const rank = p => {
            const name = normalize(p.name);
            if (name === query) return 0;
            if (name.startsWith(query)) return 1;
            return normalize(p.city) === query ? 2 : 3;
        };
        options = visible.map(p => ({p, rank:rank(p)})).sort((a,b) => a.rank-b.rank)
            .slice(0,8).map(x => x.p);
        menu.replaceChildren();
        for (const [i,p] of options.entries()) {
            const option = el('button','suggestion');
            option.id = 'suggestion-' + i;
            option.setAttribute('role','option');
            option.tabIndex = -1;
            const [,label] = C[p.category];
            const text = el('span');
            text.append(el('strong','',p.name),
                el('small','muted',[p.city,label,p.url ? '' : 'Mentett'].filter(Boolean).join(' · ')));
            option.append(categoryIcon(p.category),text);
            option.onmousedown = e => e.preventDefault();
            option.onclick = () => choose(p);
            menu.append(option);
        }
        if (!options.length) menu.append(el('p','muted', failures.length ?
            'Nincs találat az elérhető kategóriákban.' : 'Nincs ilyen hely a kiválasztott szűrőkkel.'));
        input.setAttribute('aria-expanded','true');
        show('suggestions',true);
    }

    input.addEventListener('keydown', e => {
        if (menu.classList.contains('hidden')) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            hideMenu();
        }
        if (!options.length) return;
        if (e.key === 'Enter') {
            e.preventDefault();
            choose(options[Math.max(0,focused)]);
        }
        if (['ArrowDown','ArrowUp'].includes(e.key)) {
            e.preventDefault();
            const step = e.key === 'ArrowDown' ? 1 : -1;
            focused = focused === -1 && step === -1 ? options.length-1 :
                (focused + step + options.length) % options.length;
            for (const [i,b] of [...menu.children].entries()) {
                b.setAttribute('aria-selected', String(i===focused));
            }
            const button = menu.children[focused];
            input.setAttribute('aria-activedescendant',button.id);
            button.scrollIntoView({block:'nearest'});
        }
    });
    input.addEventListener('focus', () => { if (!searching) suggest(); });
    input.addEventListener('blur', () => setTimeout(() => {
        if (document.activeElement !== input) hideMenu();
    },150));

    drawDiscovery = async function () {
        const current = ++revision;
        hideMenu();
        dataset = [];
        visible = [];
        index = null;
        markers?.clearLayers();
        closePlace();
        const stats = view === 'stats';
        if (!stats && (!onMap() || !map)) return;
        show('map-family-wrap',!!map && !picking);
        const useFamily = !stats && !picking && family.active;
        family.report(null);
        if (useFamily && family.blocked) {
            searching = true;
            info.textContent = 'A szűréshez szükség van a közeli szolgáltatások adataira.';
            show('retry',false);
            return;
        }
        const saved = stats ? [] : filtered();
        const discover = scope.value !== 'saved' && !favoriteOnly && !picking;
        // A saját napló nem tárol OSM-címkéket. Az azonosító akkor is megmarad,
        // ha a kategóriát vagy a nevet korábban átírták.
        const needCatalog = useFamily && saved.some(p=>p.id.startsWith('osm:'));
        const needed = stats || needCatalog ? keys : discover ? keys.filter(inCategory) : [];
        searching = true;
        if (stats) $('ratios').textContent = 'Statisztika betöltése…';
        else {
            info.textContent = 'Helyek betöltése…';
            show('retry', false);
        }
        const groups = await Promise.allSettled(needed.map(getCategory));
        if (revision !== current) return;
        searching = false;
        if (stats) {
            showRatios(groups);
            return;
        }
        failures = [];
        groups.forEach((group,i) => {
            if (group.status === 'rejected') failures.push(C[needed[i]][1]);
        });
        const items = groups.flatMap(g => g.value || []);
        const tagsById = needCatalog ? new Map(items.map(p=>[p.id,p.tags])) : null;
        dataset = useFamily ? saved.filter(p=>family.matches(p,tagsById?.get(p.id))) : saved;
        if (discover) {
            const linked = linkedPlaces(items);
            for (const p of items) {
                if (inCategory(p.category) && !linked.has(p.id) && matches(p.searchText) &&
                    (!useFamily || family.matches(p,p.tags))) dataset.push(p);
            }
        }
        updateMap();
    };

    facilities.setup(async p => {
        // A felhasználó szerkeszthette a kategóriát, de az OSM-azonosító változatlan.
        if (keys.includes(p.category)) {
            const match = (await getCategory(p.category)).find(item=>item.id===p.id);
            if (match) return match;
        }
        const groups = await Promise.all(keys.filter(k=>k!==p.category).map(getCategory));
        return groups.flat().find(item=>item.id===p.id);
    });
    planner.setup({keys, getCategory, linkedPlaces});
    setupAdventure({keys, getCategory, linkedPlaces, choose});
    if (map) {
        document.querySelector('.discovery').hidden = false;
        map.on('click dismissplace',closePlace);
        scope.onchange = drawDiscovery;
        $('retry').onclick = drawDiscovery;
        $('fit').onclick = () => {
            closePlace();
            if (visible.length) map.fitBounds(visible.map(p => [p.lat, p.lng]),
                {padding:[30,30],maxZoom:16});
            else map.setView([47.16,19.5],7);
        };
        map.on('moveend', () => {
            if (searching || !onMap()) return;
            if (scope.value === 'local') updateMap();
            else paint();
        });
        let timer;
        input.oninput = () => {
            clearTimeout(timer);
            hideMenu();
            query = normalize(input.value);
            timer = setTimeout(render, 150);
        };
        drawDiscovery();
    }
})();
