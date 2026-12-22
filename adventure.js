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

// Csak az egyértelmű heti OSM-szabályokat értelmezzük. A többi állapot ismeretlen.
const tripClock = new Intl.DateTimeFormat('en-GB', {
    timeZone:'Europe/Budapest', weekday:'short', hour:'2-digit', minute:'2-digit', hourCycle:'h23'
});
function tripTime(date = new Date()) {
    const parts = Object.fromEntries(tripClock.formatToParts(date).map(p=>[p.type,p.value]));
    return {day:['Mo','Tu','We','Th','Fr','Sa','Su'].indexOf(parts.weekday.slice(0,2)),
        minute:Number(parts.hour)*60 + Number(parts.minute)};
}

function tripOpen(hours, {day,minute}) {
    if (!hours) return null;
    if (hours === '24/7') return true;
    const days = ['Mo','Tu','We','Th','Fr','Sa','Su'];
    let open = false;
    for (const rule of hours.split(';')) {
        const match = rule.trim().match(/^((?:[A-Z][a-z](?:-[A-Z][a-z])?,?)+)\s+(.+)$/);
        const schedule = match ? match[2] : rule.trim();
        const active = new Set();
        if (match && !/^[A-Z][a-z](-[A-Z][a-z])?(,[A-Z][a-z](-[A-Z][a-z])?)*$/.test(match[1])) return null;
        for (const range of (match ? match[1] : 'Mo-Su').split(',')) {
            const [a,b=a] = range.split('-').map(d=>days.indexOf(d));
            if (!(a>=0 && b>=0)) return null;
            for (let i=a; ; i=(i+1)%7) {
                active.add(i);
                if (i===b) break;
            }
        }
        if (schedule==='off' || schedule==='closed') {
            if (active.has(day)) open = false;
            continue;
        }
        if (active.has(day)) open = false;
        for (const period of schedule.split(',')) {
            const times = period.trim().match(/^(\d{1,2}):([0-5]\d)-(\d{1,2}):([0-5]\d)$/);
            if (!times) return null;
            const start = 60*Number(times[1])+Number(times[2]);
            const end = 60*Number(times[3])+Number(times[4]);
            if (start>=1440 || end>1440 || start===end) return null;
            if (active.has(day) && minute>=start && (end<start || minute<end)) open = true;
            if (end<start && active.has((day+6)%7) && minute<end) open = true;
        }
    }
    return open;
}

function tripSetting(key, tags) {
    const indoor = tags.indoor==='yes' || tags.indoor_seating==='yes' || tags.location==='indoor';
    const outdoor = tags.outdoor==='yes' || tags.outdoor_seating==='yes' || tags.location==='outdoor';
    if (indoor && outdoor) return 'both';
    if (indoor) return 'in';
    if (outdoor && key!=='food') return 'out';
    if (key==='food' && tags.indoor_seating==='no') return outdoor ? 'out' : '';
    if (tags.indoor==='no') return 'out';
    if (key==='food' && outdoor) return 'both~';
    if (['museum','food'].includes(key) || tags.tourism==='aquarium') return 'in~';
    if (['play','zoo','park'].includes(key) || ['swimming_area','beach_resort'].includes(tags.leisure)) return 'out~';
    return '';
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
        byCar = true;
        if (items) measure();
    }

    function mapOrigin() {
        town.value = '';
        setOrigin(map ? map.getCenter().wrap() : {lat:47.4979, lng:19.0402},
            map ? 'Térkép közepe' : 'Budapest');
    }

    let worker, timer, request = 0, byCar = true;

    function resetRoutes() {
        request++;
        clearTimeout(timer);
        distances = filtered = ideas = pick = null;
        family.report(null);
        clearAdvice();
        clearTimeout(refresh);
        surprise.disabled = true;
        results.replaceChildren();
        for (const id of ['trip-road-error','trip-more','trip-all']) show(id, false);
        show('trip-info', byCar);
        $('trip-mode').textContent = byCar ? 'Becsült autóút' : 'Légvonalban';
        $('trip-radius').setAttribute('aria-label', byCar ? 'Legnagyobb autós távolság' : 'Keresési távolság légvonalban');
    }

    function measure() {
        resetRoutes();
        const id = request;
        function complete(meters) {
            clearTimeout(timer);
            distances = items.map((p,i) => ({p, meters:meters[i]}))
                .filter(row => row.meters >= 0 && row.meters <= 100000)
                .sort((a,b) => a.meters - b.meters);
            filter();
        }
        if (!items.length || !byCar) {
            complete(items.map(p => straightLineDistance(origin,p)));
            return;
        }
        function failed(noRoad = false) {
            if (id !== request || !dialog.open) return;
            clearTimeout(timer);
            if (!noRoad) {
                worker?.terminate();
                worker = null;
            }
            $('trip-count').textContent = 'Nincs útvonal';
            $('trip-road-error').querySelector('span').textContent = noRoad
                ? 'Nincs közeli autóút az indulási pontnál. Válassz másik helyet.'
                : 'Az úthálózat nem érhető el. Próbáld újra, vagy válts légvonalbeli keresésre.';
            show('trip-retry', !noRoad);
            show('trip-road-error', true);
        }
        $('trip-count').textContent = worker ? 'Útkeresés…' : 'Úthálózat betöltése…';
        try {
            worker ??= new Worker('./routing.js');
            worker.onmessage = ({data}) => {
                if (id !== request || data.id !== id || !dialog.open) return;
                if (data.error || !data.meters) failed(!data.error);
                else complete(data.meters);
            };
            worker.onerror = () => failed();
            timer = setTimeout(failed, 30000);
            // Csak koordinátákat adunk át, a személyes mentésekre nincs szükség.
            worker.postMessage({id, origin:{lat:origin.lat,lng:origin.lng},
                points:items.map(({lat,lng}) => ({lat,lng}))});
        } catch {
            failed();
        }
    }

    $('trip-air').onclick = () => {
        byCar = false;
        measure();
    };
    $('trip-retry').onclick = () => {
        byCar = true;
        measure();
    };

    const visited = row => linked.get(row.p.id)?.status === 'visited';

    const family = facilities.filters($('trip-family'),filter);
    const selected = new Set();
    const setting = $('trip-setting');
    const onlyOpen = $('trip-open');
    const tip = $('trip-weather');
    const advice = $('trip-advice');
    const labels = {in:'Beltéri',out:'Kültéri',both:'Beltéri és kültéri'};
    const fits = (p,type) => p.setting.startsWith(type) || p.setting.startsWith('both');
    let forecastRequest, refresh;

    function clearAdvice() {
        forecastRequest?.abort();
        forecastRequest = null;
        advice.textContent = '';
        tip.disabled = !ideas?.length;
    }

    function filter() {
        if (!distances || !dialog.open) return;
        if (family.blocked) {
            filtered = ideas = pick = null;
            clearAdvice();
            clearTimeout(refresh);
            surprise.disabled = true;
            results.replaceChildren();
            show('trip-more',false);
            show('trip-all',false);
            $('trip-count').textContent = 'Szűrés szünetel';
            return;
        }
        const now = tripTime();
        filtered = distances.filter(row => row.meters <= radius * 1000 &&
            (!selected.size || selected.has(row.p.category)) &&
            (!hideVisited.checked || !visited(row)) &&
            (!setting.value || fits(row.p,setting.value)) &&
            (!onlyOpen.checked || tripOpen(row.p.hours,now)===true) &&
            (!family.active || family.matches(row.p,row.p.tags)));
        family.report(filtered.length);
        ideas = filtered.filter(row => !visited(row));
        surprise.disabled = !ideas.length;
        pick = null;
        clearAdvice();
        renderResults();
        clearTimeout(refresh);
        if (onlyOpen.checked) refresh = setTimeout(filter,60000 - Date.now()%60000);
    }

    tip.onclick = async () => {
        clearAdvice();
        if (pick) {
            pick = null;
            renderResults();
        }
        const now = tripTime();
        const candidates = ideas.filter(({p})=>p.setting && tripOpen(p.hours,now)!==false);
        const outside = candidates.find(({p})=>fits(p,'out'));
        const inside = candidates.find(({p})=>fits(p,'in'));
        if (!outside && !inside) {
            advice.textContent = 'Nincs ajánlható új hely a szűrőkkel. Próbálj nagyobb távolságot.';
            return;
        }
        const controller = new AbortController();
        forecastRequest = controller;
        tip.disabled = true;
        advice.textContent = 'Mai előrejelzés lekérése…';
        const timeout = setTimeout(()=>controller.abort(),12000);
        try {
            // Legfeljebb két célpont időjárását kérjük le, csak külön gombnyomásra.
            const first = outside || inside;
            let data = await weather.forecast(first.p,controller.signal);
            const rain = data.daily.precipitation_probability_max[0];
            const current = data.current;
            const pleasant = Number.isFinite(rain) && rain<50 && [0,1,2,3].includes(current.weather_code) &&
                Number.isFinite(current.wind_speed_10m) &&
                current.temperature_2m>=5 && current.temperature_2m<32 && current.wind_speed_10m<40;
            const choice = pleasant ? first : inside;
            if (choice && choice!==first) data = await weather.forecast(choice.p,controller.signal);
            if (forecastRequest!==controller) return;
            if (!choice) {
                advice.textContent = 'Most inkább beltéri programot ajánlunk. Bővítsd a szűrést beltéri helyekkel.';
                return;
            }
            pick = choice;
            const chance = data.daily.precipitation_probability_max[0];
            advice.textContent = (choice===outside && pleasant ? 'Szabadtéri tipp' : 'Beltéri tipp') +
                ' · ' + Math.round(data.current.temperature_2m) + ' °C' +
                (Number.isFinite(chance) ? ' · Ma ' + chance + '% csapadékesély' : '') + ' · Open-Meteo';
            renderResults();
        } catch {
            if (forecastRequest===controller) advice.textContent = 'Az időjárás most nem érhető el. Próbáld újra később.';
        } finally {
            clearTimeout(timeout);
            if (forecastRequest===controller) tip.disabled = false;
        }
    };

    function card({p, meters}) {
        const box = el('article','trip-card');
        const title = el(map ? 'button' : 'div','trip-title');
        const name = el('span');
        name.append(el('strong','',p.name),
            el('small','muted',[p.city, C[p.category][1]].filter(Boolean).join(' · ')));
        const distance = meters < 999.5 ? Math.round(meters) + ' m' : km.format(meters/1000) + ' km';
        const badge = el('span','trip-distance');
        if (byCar) badge.append(mapIcon('car'));
        badge.append((byCar ? 'kb. ' : '') + distance);
        title.append(categoryIcon(p.category), name, badge);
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
        box.append(title);
        const info = el('div','trip-tags');
        if (p.setting) info.append(el('span','',labels[p.setting.replace('~','')] +
            (p.setting.endsWith('~') ? ' · becsült' : '')));
        const open = tripOpen(p.hours,tripTime());
        if (open!==null) {
            const tag = el('span',open ? 'open-now' : '',open ? 'Most nyitva' : 'Most zárva');
            tag.title = p.hours;
            info.append(tag);
        }
        if (info.childElementCount) box.append(info);
        box.append(facilities.button(p), actions, destinationTools(p));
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
            results.append(el('p','muted',family.active ?
                'Nincs igazolt találat. Kapcsolj ki egy feltételt a családbarát szűrőknél, vagy növeld a távolságot.' :
                'Nincs találat. Próbálj másik távolságot, kategóriát vagy indulási helyet.'));
        }
    }

    async function load() {
        const current = ++session;
        show('trip-failed', false);
        resetRoutes();
        $('trip-count').textContent = 'Helyek betöltése…';
        town.disabled = $('trip-town').querySelector('button').disabled = true;
        items = null;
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

    for (const key of ['',...keys]) {
        const b = key ? categoryLabel(key,C[key][1],'button') : el('button','','Összes');
        b.dataset.key = key;
        b.setAttribute('aria-pressed',String(!key));
        b.onclick = () => {
            if (!key) selected.clear();
            else if (selected.has(key)) selected.delete(key);
            else selected.add(key);
            if (selected.size===keys.length) selected.clear();
            for (const option of category.children) {
                option.setAttribute('aria-pressed',option.dataset.key ? selected.has(option.dataset.key) : !selected.size);
            }
            $('trip-summary').textContent = selected.size ? [...selected].map(k=>C[k][1]).join(' · ') : 'Minden kategória';
            filter();
        };
        category.append(b);
    }
    setting.onchange = onlyOpen.onchange = hideVisited.onchange = filter;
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

    tip.prepend(mapIcon('drop'));
    tip.title = 'Az Open-Meteo legfeljebb két célpont kerekített koordinátáit kapja meg.';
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
        clearAdvice();
        const pool = pick && ideas.length > 1 ? ideas.filter(row => row !== pick) : ideas;
        pick = pool[Math.floor(Math.random() * pool.length)];
        renderResults();
        results.scrollIntoView({block:'nearest'});
    };
    $('trip-all').onclick = () => { clearAdvice(); pick = null; renderResults(); };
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
        clearAdvice();
        clearTimeout(refresh);
        locationRequest++;
        request++;
        clearTimeout(timer);
        worker?.terminate();
        worker = null;
        origin = items = distances = filtered = ideas = linked = pick = null;
        results.replaceChildren();
        towns.clear();
        $('trip-towns').replaceChildren();
    };
    if (map) map.on('pickingchange', () =>
        show('adventure-open', !picking && (view === 'home' || view === 'map')));
}
