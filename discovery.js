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
                hours: String(t.opening_hours || ''),
                url: 'https://www.openstreetmap.org/' + o.type + '/' + o.id
            });
        }
        if (!items.size) throw new Error('Nincs érvényes helyadat');
        for (const p of items.values()) p.searchText = normalize(p.name + ' ' + p.city);
        return [...items.values()];
    }

    function makePopup(p) {
        const popup = el('div');

        popup.append(
            categoryLabel(p.category, p.name, 'strong'),
            el('p', '', 'Még nem mentett hely')
        );

        if (p.city) popup.append(el('p', '', p.city));

        const link = el('a', '', 'OpenStreetMap adatlap');
        link.href = p.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';


        for (const [status, label] of [
            ['planned', '🚩 Bakancslistára'],
            ['visited', '✓ Meglátogattuk']
        ]) {
            const button = el('button', 'discovery-save', label);

            button.onclick = () => {
                map.closePopup();

                const saved = places.find(x => x.id === p.id);
                if (saved) {
                    openDetail(saved.id);
                    return;
                }

                resetPick();

                openEditor({
                    ...p,
                    status,
                    date: status === 'visited' ? today() : '',
                    notes: ''
                });

                editing = p.id;
            };

            popup.append(button);
        }

        if (p.hours) popup.append(el('p', '', 'Nyitvatartás (OSM): ' + p.hours));
        popup.append(link, directionsFor(p), destinationTools(p));
        return popup;
    }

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

    function popupAt(p) {
        let content;
        if (p.url) {
            content = makePopup(p);
        } else {
            content = el('div');
            content.append(categoryLabel(p.category,p.name,'strong'), el('div', '', p.city || C[p.category][1]));
            const details = el('button', '', 'Részletek');
            details.onclick = () => openDetail(p.id);
            content.append(details);
        }
        L.popup({maxWidth: 210, maxHeight: 208, offset: [0,-12], autoPanPaddingTopLeft:[10,64], autoPanPaddingBottomRight:[10,24]})
            .setLatLng(p).setContent(content).openOn(map);
    }

    function pointMarker(p) {
        const [,,color] = C[p.category];
        const pin = el('div', 'pin' + (p.status === 'planned' ? ' planned' : ''));
        pin.style.setProperty('--pin',color);
        pin.append(mapIcon(p.category));
        const icon = L.divIcon({
            className: 'custom-pin' + (p.url ? ' unsaved' : ''),
            html: pin, iconSize:[34,34], iconAnchor:[17,34]
        });
        return L.marker(p, {icon, title:p.name}).on('click', () => popupAt(p));
    }

    function clusterMarker(feature) {
        const {point_count: count, cluster_id: id} = feature.properties;
        const [lng, lat] = feature.geometry.coordinates;
        const size = count >= 1000 ? 50 : count >= 100 ? 44 : 38;
        const icon = L.divIcon({
            className:'cluster', html:el('span','',String(count)), iconSize:[size,size]
        });
        return L.marker([lat,lng], {icon, title:count + ' hely'}).on('click', () => {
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
                item.onclick = () => popupAt(place);
                list.append(item);
            }
            L.popup({maxHeight:190,maxWidth:210,autoPanPaddingTopLeft:[10,64],autoPanPaddingBottomRight:[10,24]}).setLatLng([lat,lng]).setContent(list).openOn(map);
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
        const saved = filtered();
        visible = [...saved, ...dataset].filter(p => !local || bounds.contains(p));
        const points = visible.map(p => ({
            type: 'Feature', properties: p, geometry: {type:'Point', coordinates:[p.lng,p.lat]}
        }));
        index = new Supercluster({radius:124, maxZoom:map.getMaxZoom()}).load(points);
        paint();
        const summary = visible.length.toLocaleString('hu-HU') + ' hely';
        info.textContent = failures.length ? summary + ' · Nem elérhető: ' + failures.join(', ')
            : picking ? 'Koppints a kívánt helyre.'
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
        popupAt(p);
        $('map').scrollIntoView({block:'center'});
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
        map?.closePopup();
        const stats = view === 'stats';
        if (!stats && (!onMap() || !map)) return;
        const discover = scope.value !== 'saved' && !favoriteOnly && !picking;
        const needed = stats ? keys : discover ? keys.filter(inCategory) : [];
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
        const linked = linkedPlaces(items);
        dataset = items.filter(p => !linked.has(p.id) && matches(p.searchText));
        updateMap();
    };

    planner.setup({keys, getCategory, linkedPlaces});
    setupAdventure({keys, getCategory, linkedPlaces, choose});
    if (map) {
        document.querySelector('.discovery').hidden = false;
        scope.onchange = drawDiscovery;
        $('retry').onclick = drawDiscovery;
        $('fit').onclick = () => {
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
