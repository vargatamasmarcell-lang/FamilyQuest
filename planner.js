'use strict';

const planner = (() => {
    const key = 'familyquest.dayplan.v1';
    const dialog = $('planner');
    const input = $('plan-search');
    const list = $('plan-stops');
    const options = $('plan-options');
    const empty = () => ({date:today(), round:false, stops:[]});
    const number = new Intl.NumberFormat('hu-HU',{maximumFractionDigits:1});
    let plan = empty(), readable = true, persisted = true;
    let catalogs, available = [], bucket = false, revision = 0, pageSize = 6;
    let worker, timer, request = 0;
    const contains = p => plan.stops.some(s => s.id === p.id);
    const distance = d => d < 999.5 ? Math.round(d) + ' m' : number.format(d/1000) + ' km';

    function stop(p) {
        const {id, name, city, lat, lng, category} = clean(p);
        return {id,name,city,lat,lng,category,time:/^([01]\d|2[0-3]):[0-5]\d$/.test(p.time) ? p.time : ''};
    }

    try {
        const stored = localStorage.getItem(key);
        if (stored) {
            const saved = JSON.parse(stored);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(saved.date) || !Array.isArray(saved.stops)) throw Error();
            plan = {date:saved.date, round:saved.round === true, stops:saved.stops.map(stop)};
        }
    } catch {
        readable = persisted = false;
    }

    function status() {
        $('plan-storage').textContent = persisted ? 'Automatikus mentés ebben a böngészőben.' :
            'A tárhely nem írható vagy a korábbi terv sérült. A változások csak ezen a lapon maradnak meg.';
        const times = plan.stops.map(s=>s.time).filter(Boolean);
        $('plan-warning').textContent = times.some((t,i) => i && t <= times[i-1])
            ? 'A megadott időpontok sorrendje eltér a megállók sorrendjétől.' : '';
    }

    function savePlan() {
        if (readable) {
            try {
                localStorage.setItem(key,JSON.stringify(plan));
                persisted = true;
            } catch {
                persisted = false;
            }
        }
        status();
        updateButtons();
    }

    function setButton(button) {
        const added = plan.stops.some(s => s.id === button.dataset.stop);
        button.replaceChildren(mapIcon(added ? 'check' : 'plus'), added ? 'Tervben · Megnyitás' : 'Napi tervhez');
        button.classList.toggle('added',added);
    }

    function updateButtons() {
        const count = plan.stops.length;
        $('plan-count').textContent = count ? count + ' megálló' : 'Összeállítás';
        document.querySelectorAll('.plan-add').forEach(setButton);
    }

    function button(p) {
        const b = el('button','plan-add');
        b.type = 'button';
        b.dataset.stop = p.id;
        setButton(b);
        b.onclick = () => {
            if (contains(p)) return open();
            add(p);
            if (!persisted) open();
        };
        return b;
    }

    function add(p) {
        if (contains(p)) return;
        plan.stops.push(stop(p));
        savePlan();
        if (dialog.open) {
            input.blur();
            clearSearch();
            render();
            list.lastElementChild?.scrollIntoView({block:'nearest'});
        }
    }

    function clearSearch() {
        input.value = '';
        bucket = false;
        pageSize = 6;
        $('plan-bucket').setAttribute('aria-pressed','false');
        options.replaceChildren();
    }

    function suggest() {
        const q = normalize(input.value);
        options.replaceChildren();
        if (!q && !bucket) return;
        const words = q.split(' ');
        const pool = bucket ? places.filter(p=>p.status === 'planned') : available;
        const added = new Set(plan.stops.map(s=>s.id));
        const matches = pool.filter(p => {
            if (added.has(p.id)) return false;
            const text = p.searchText || normalize(p.name + ' ' + p.city);
            return words.every(w=>text.includes(w));
        });
        for (const p of matches.slice(0,pageSize)) {
            const addStop = el('button','plan-option');
            const desc = el('span');
            desc.append(el('strong','',p.name),el('small','muted',[p.city,C[p.category][1]].filter(Boolean).join(' · ')));
            addStop.append(categoryIcon(p.category),desc,mapIcon('plus'));
            addStop.onclick = () => add(p);
            options.append(addStop);
        }
        if (!matches.length) options.append(el('p','muted',bucket
            ? 'Nincs több hozzáadható hely a bakancslistán.' : 'Nincs új találat a betöltött helyek között.'));
        if (matches.length > pageSize) {
            const more = el('button','subtle','További helyek');
            more.onclick = () => { pageSize += 10; suggest(); };
            options.append(more);
        }
    }

    async function load() {
        const id = ++revision;
        const {keys,getCategory,linkedPlaces} = catalogs;
        const info = $('plan-data');
        info.textContent = 'Helyszínek betöltése…';
        available = places.map(p=>({...stop(p),searchText:normalize(p.name + ' ' + p.city)}));
        const groups = await Promise.allSettled(keys.map(getCategory));
        if (id !== revision || !dialog.open) return;
        const items = groups.flatMap(g=>g.value || []);
        const linked = linkedPlaces(items);
        for (const p of items) if (!linked.has(p.id)) available.push(p);
        info.replaceChildren();
        if (groups.some(g=>g.status==='rejected')) {
            const retry = el('button','subtle','Újrapróbálás');
            retry.onclick = load;
            info.append('Néhány kategória hiányzik. ', retry);
        }
        suggest();
    }

    function change(i, delta) {
        if (delta) {
            const j = i + delta;
            [plan.stops[i],plan.stops[j]] = [plan.stops[j],plan.stops[i]];
        } else {
            plan.stops.splice(i,1);
        }
        savePlan();
        render();
        suggest();
    }

    function card(p, i) {
        const box = el('article','plan-stop');
        if (i) box.append(el('div','plan-leg'));
        const title = el('div','plan-place');
        const name = el('div');
        name.append(el('strong','',p.name), el('small','muted',[p.city,C[p.category][1]].filter(Boolean).join(' · ')));
        title.append(el('span','plan-index',i+1), name);
        const tools = el('div','plan-controls');
        const time = el('input');
        time.type = 'time';
        time.title = 'Tervezett időpont (nem kötelező)';
        time.value = p.time;
        time.setAttribute('aria-label', p.name + ' időpontja');
        time.onchange = () => { p.time = time.value; savePlan(); };
        tools.append(time);
        for (const [label,icon,delta] of [['Feljebb','up',-1],['Lejjebb','down',1],['Eltávolítás','close',0]]) {
            const b = el('button','plan-move');
            b.title = label;
            b.setAttribute('aria-label',label + ' – ' + p.name);
            b.append(mapIcon(icon));
            b.disabled = i+delta < 0 || i+delta >= plan.stops.length;
            b.onclick = () => change(i,delta);
            tools.append(b);
        }
        box.append(title,tools);
        const actions = directionsFor(p);
        actions.prepend(weather.button(p));
        box.append(actions);
        return box;
    }

    function links(points) {
        const target = $('plan-routes');
        target.replaceChildren();
        // Mobilon a Google Maps legfeljebb három köztes pontot támogat.
        for (let i=0; i<points.length-1; i+=4) {
            const part = points.slice(i,i+5).map(p=>p.lat+','+p.lng);
            const params = new URLSearchParams({api:1, travelmode:'driving',
                origin:part.shift(), destination:part.pop()});
            if (part.length) params.set('waypoints',part.join('|'));
            const a = el('a','primary',points.length <= 5 ? 'Útvonal a Google Mapsben' :
                'Google Maps · ' + (1+i/4) + '. szakasz');
            a.href = 'https://www.google.com/maps/dir/?' + params;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            a.append(mapIcon('external'));
            target.append(a);
        }
    }

    function compute() {
        const id = ++request;
        clearTimeout(timer);
        const points = plan.stops.map(({lat,lng})=>({lat,lng}));
        const count = points.length;
        const total = $('plan-total');
        const caption = $('plan-caption');
        show('plan-retry',false);
        if (count > 1 && plan.round) points.push(points[0]);
        links(points);
        caption.textContent = count + ' megálló';
        if (count < 2) {
            total.textContent = count ? 'Indulási pont' : 'Új kirándulás';
            return;
        }
        const legs = list.querySelectorAll('.plan-leg');
        total.textContent = 'Számítás…';
        for (const leg of legs) leg.textContent = 'Útkeresés…';
        function failed() {
            if (id !== request || !dialog.open) return;
            clearTimeout(timer);
            worker?.terminate();
            worker = null;
            total.textContent = 'Nincs távolságadat';
            for (const leg of legs) leg.textContent = 'Úthálózat nem elérhető';
            show('plan-retry',true);
        }
        try {
            worker ??= new Worker('./routing.js');
            worker.onerror = failed;
            worker.onmessage = ({data}) => {
                if (id !== request || data.id !== id || !dialog.open) return;
                clearTimeout(timer);
                if (data.error || data.legs?.length !== legs.length) return failed();
                let sum = 0;
                data.legs.forEach((value,i) => {
                    const prefix = i === count-1 ? 'Vissza az első megállóhoz · ' : '';
                    legs[i].textContent = prefix + (value >= 0 ? 'Autóval kb. ' + distance(value) : 'Ismeretlen úthossz');
                    sum += value;
                });
                total.textContent = data.legs.includes(-1) ? 'Hiányos útvonal' : 'Kb. ' + distance(sum);
            };
            timer = setTimeout(failed,45000);
            worker.postMessage({id, itinerary:points});
        } catch { failed(); }
    }

    function render() {
        $('plan-date').value = plan.date;
        $('plan-round').checked = plan.round;
        $('plan-round').disabled = plan.stops.length < 2;
        show('plan-reset',!readable || plan.stops.length > 0);
        show('plan-note',plan.stops.length > 1);
        list.replaceChildren(...plan.stops.map(card));
        if (plan.stops.length < 2) list.append(el('div','empty',plan.stops.length
            ? 'Adj hozzá még egy megállót az útvonalhoz.'
            : 'Keresd meg az első megállót, vagy válassz a bakancslistáról.'));
        else if (plan.round) list.append(el('div','plan-leg'));
        status();
        compute();
    }

    function open() {
        clearSearch();
        dialog.showModal();
        dialog.scrollTop = 0;
        render();
        load();
    }

    input.oninput = () => { pageSize = 6; suggest(); };
    $('plan-bucket').onclick = () => {
        bucket = !bucket;
        pageSize = 6;
        input.value = '';
        $('plan-bucket').setAttribute('aria-pressed',String(bucket));
        suggest();
    };
    $('plan-date').onchange = e => {
        plan.date = e.target.value || today();
        e.target.value = plan.date;
        savePlan();
    };
    $('plan-round').onchange = e => { plan.round = e.target.checked; savePlan(); render(); };
    $('plan-retry').onclick = compute;
    $('plan-reset').onclick = () => {
        if (!confirm(readable ? 'Törlöd a napi tervet? Az élmények és a bakancslista megmaradnak.'
            : 'A korábbi terv nem olvasható. Felülírod egy üres tervvel?')) return;
        plan = empty();
        readable = true;
        clearSearch();
        savePlan();
        render();
    };
    dialog.addEventListener('close', () => {
        if (dialog.open) return;
        revision++;
        request++;
        clearTimeout(timer);
        worker?.terminate();
        worker = null;
        available = [];
        list.replaceChildren();
    });
    $('plan-open').onclick = open;
    $('trip-plan').onclick = open;
    $('plan-open').prepend(mapIcon('plan'));
    $('plan-open').append(mapIcon('down'));
    $('trip-plan').prepend(mapIcon('plan'));
    if (map) map.on('pickingchange', () =>
        show('plan-open', !picking && ['home','map','wishlist'].includes(view)));
    updateButtons();
    return {button, setup: sources => { catalogs = sources; }};
})();
