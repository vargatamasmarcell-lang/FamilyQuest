'use strict';

function directionsFor(p) {
    const links = el('div', 'route-links');
    const destination = encodeURIComponent(p.lat + ',' + p.lng);
    for (const [label, url] of [
        ['Google Maps', 'https://www.google.com/maps/dir/?api=1&destination=' + destination],
        ['Waze', 'https://www.waze.com/ul?ll=' + destination + '&navigate=yes']
    ]) {
        const a = el('a', '', label);
        a.append(mapIcon('external'));
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        links.append(a);
    }
    return links;
}

// Gömbi távolság méterben. A településkereső térképhiba esetén is működik.
function straightLineDistance(a, b) {
    const rad = Math.PI / 180;
    const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 +
        Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(Math.min(1, h)));
}

function setupAdventure({keys, getCategory, linkedPlaces, choose}) {
    const dialog = $('adventure');
    const gps = $('trip-gps');
    const town = $('trip-input');
    const category = $('trip-category');
    const hideVisited = $('trip-hide');
    const surprise = $('surprise');
    const results = $('trip-results');
    const message = $('trip-message');
    const towns = new Map();
    const km = new Intl.NumberFormat('hu-HU', {maximumFractionDigits: 1});
    let session = 0, locationRequest = 0, radius = 25;
    let origin, items, linked, distances, filtered, ideas, pick, shown;

    // A helyszínadatokból becsült középpontot csak a kiválasztott településre számoljuk.
    function median(values) {
        values.sort((a,b) => a - b);
        const mid = Math.floor(values.length / 2);
        return values.length % 2 ? values[mid] : (values[mid-1] + values[mid]) / 2;
    }

    function setOrigin(point, label) {
        locationRequest++;
        gps.disabled = false;
        message.textContent = '';
        $('trip-origin').textContent = 'Indulás innen · ' + label;
        origin = point;
        if (items) measure();
    }

    function mapOrigin() {
        town.value = '';
        setOrigin(map ? map.getCenter().wrap() : {lat:47.4979, lng:19.0402},
            map ? 'Térkép közepe' : 'Budapest');
    }

    function measure() {
        distances = items.map(p => ({p, meters: straightLineDistance(origin, p)}))
            .filter(row => row.meters <= 100000)
            .sort((a,b) => a.meters - b.meters);
        filter();
    }

    const visited = row => linked.get(row.p.id)?.status === 'visited';

    function filter() {
        if (!distances) return;
        filtered = distances.filter(row => row.meters <= radius * 1000 &&
            (!category.value || category.value === row.p.category) &&
            (!hideVisited.checked || !visited(row)));
        ideas = filtered.filter(row => !visited(row));
        surprise.disabled = !ideas.length;
        pick = null;
        renderResults();
    }

    function card({p, meters}) {
        const box = el('article','trip-card');
        const title = el(map ? 'button' : 'div','trip-title');
        const name = el('span');
        name.append(el('strong','',p.name),
            el('small','muted',[p.city, C[p.category][1]].filter(Boolean).join(' · ')));
        const distance = meters < 1000 ? Math.round(meters) + ' m' : km.format(meters/1000) + ' km';
        title.append(categoryIcon(p.category), name, el('span','trip-distance', distance));
        if (map) title.title = 'Mutasd a térképen';
        if (map) title.onclick = () => {
            const place = linked.get(p.id) || p;
            dialog.close();
            choose(place);
        };

        const actions = el('div','trip-actions');
        const saved = linked.get(p.id);
        const control = el(saved ? 'span' : 'button','trip-save');
        if (saved) {
            control.append(mapIcon('check'), saved.status === 'visited' ? 'Meglátogatva' : 'Bakancslistán');
        } else {
            control.append(mapIcon('flag'), 'Bakancslistára');
            control.onclick = async () => {
                if (control.disabled || places.some(other => other.id === p.id)) return;
                actions.querySelector('.trip-error')?.remove();
                control.disabled = true;
                const current = session;
                const ok = await save([...places, clean({...p, status:'planned'})]);
                if (current !== session || !dialog.open) return;
                if (!ok) {
                    control.disabled = false;
                    control.after(el('small','trip-error','Sikertelen mentés. Ellenőrizd a tárhelyet.'));
                    return;
                }
                linked.set(p.id, places.find(other => other.id === p.id));
                box.replaceWith(card({p, meters}));
            };
        }
        actions.append(control, directionsFor(p));
        box.append(title, actions);
        return box;
    }

    function more() {
        const batch = filtered.slice(shown, shown + 8);
        results.append(...batch.map(card));
        shown += batch.length;
        show('trip-more', shown < filtered.length);
    }

    function renderResults() {
        $('trip-count').textContent = pick ? 'Mai tippünk' : filtered.length.toLocaleString('hu-HU') + ' találat';
        show('trip-all', !!pick);
        results.replaceChildren();
        if (pick) {
            show('trip-more', false);
            results.append(card(pick));
            return;
        }
        shown = 0;
        more();
        if (items.length && !filtered.length) {
            results.append(el('p','muted','Nincs találat. Próbálj másik távolságot, kategóriát vagy indulási helyet.'));
        }
    }

    async function load() {
        const current = ++session;
        show('trip-failed', false);
        show('trip-more', false);
        show('trip-all', false);
        $('trip-count').textContent = 'Helyek betöltése…';
        surprise.disabled = town.disabled = $('trip-town').querySelector('button').disabled = true;
        results.replaceChildren();
        items = distances = null;
        const groups = await Promise.allSettled(keys.map(getCategory));
        if (current !== session || !dialog.open) return;
        const failed = keys.filter((key,i) => groups[i].status === 'rejected');
        if (failed.length) {
            $('trip-failed').querySelector('span').textContent =
                'Nem töltődött be: ' + failed.map(k => C[k][1]).join(', ');
            show('trip-failed', true);
        }
        items = groups.flatMap(group => group.value || []);
        linked = linkedPlaces(items);
        towns.clear();
        for (const p of items) {
            if (!p.city) continue;
            const key = normalize(p.city);
            if (!towns.has(key)) towns.set(key, []);
            towns.get(key).push(p);
        }
        town.disabled = $('trip-town').querySelector('button').disabled = !towns.size;
        measure();
    }

    for (const key of keys) category.add(new Option(C[key][1], key));
    category.onchange = hideVisited.onchange = filter;
    for (const value of [5,10,25,50,100]) {
        const button = el('button','',value + ' km');
        button.setAttribute('aria-pressed', value === radius);
        button.onclick = () => {
            radius = value;
            for (const b of $('trip-radius').children) b.setAttribute('aria-pressed', b === button);
            filter();
        };
        $('trip-radius').append(button);
    }

    $('trip-center').prepend(mapIcon('fit'));
    $('trip-center').disabled = !map;
    $('trip-center').onclick = mapOrigin;
    gps.prepend(mapIcon('gps'));
    gps.onclick = () => {
        const request = ++locationRequest;
        gps.disabled = true;
        message.textContent = 'Helymeghatározás folyamatban…';
        function unavailable() {
            if (request !== locationRequest || !dialog.open) return;
            gps.disabled = false;
            message.textContent = 'A helyzeted nem elérhető. Írj be egy települést, vagy használd a térkép közepét.';
        }
        if (!navigator.geolocation) return unavailable();
        navigator.geolocation.getCurrentPosition(({coords}) => {
            if (request !== locationRequest || !dialog.open) return;
            town.value = '';
            setOrigin({lat:coords.latitude, lng:coords.longitude}, 'Saját helyem');
        }, unavailable, {timeout: 10000, maximumAge: 60000});
    };

    town.oninput = () => {
        const prefix = normalize(town.value);
        const list = $('trip-towns');
        list.replaceChildren();
        if (!prefix) return;
        for (const [key, group] of towns) {
            if (key.startsWith(prefix)) list.append(new Option(group[0].city, group[0].city));
            if (list.children.length >= 8) break;
        }
    };
    $('trip-town').onsubmit = event => {
        event.preventDefault();
        const group = towns.get(normalize(town.value));
        if (!group) {
            message.textContent = 'Ez a település nem szerepel a betöltött adatokban. Próbálj egy közeli települést.';
            return;
        }
        town.value = group[0].city;
        town.blur();
        setOrigin({lat:median(group.map(p => p.lat)), lng:median(group.map(p => p.lng))},
            town.value + ' (becsült középpont)');
    };
    surprise.onclick = () => {
        const pool = pick && ideas.length > 1 ? ideas.filter(row => row !== pick) : ideas;
        pick = pool[Math.floor(Math.random() * pool.length)];
        renderResults();
        results.scrollIntoView({block:'nearest'});
    };
    $('trip-all').onclick = () => { pick = null; renderResults(); };
    $('trip-more').onclick = more;
    $('trip-failed').querySelector('button').onclick = load;
    $('adventure-open').onclick = () => {
        dialog.showModal();
        dialog.scrollTop = 0;
        mapOrigin();
        load();
    };
    dialog.onclose = () => {
        if (dialog.open) return;
        session++;
        locationRequest++;
        origin = items = distances = filtered = ideas = linked = pick = null;
        results.replaceChildren();
        towns.clear();
        $('trip-towns').replaceChildren();
    };
    if (map) map.on('pickingchange', () =>
        show('adventure-open', !picking && (view === 'home' || view === 'map')));
}
