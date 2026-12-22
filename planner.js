'use strict';

const planner = (() => {
    const key = 'familyquest.dayplan.v1';
    const dialog = $('planner');
    const input = $('plan-search');
    const list = $('plan-stops');
    const options = $('plan-options');
    const empty = () => ({date:today(), round:false, stops:[], home:null, usage:7, price:600});
    const number = new Intl.NumberFormat('hu-HU',{maximumFractionDigits:1});
    let plan = empty(), readable = true, persisted = true;
    let catalogs, available = [], bucket = false, revision = 0, pageSize = 6;
    let worker, timer, request = 0;
    const contains = p => plan.stops.some(s => s.id === p.id);
    const distance = d => d < 999.5 ? Math.round(d) + ' m' : number.format(d/1000) + ' km';

    const usage = $('plan-usage'), price = $('plan-price'), home = $('plan-home');
    const optimise = $('plan-optimise'), viewMap = $('plan-view'), orderInfo = $('plan-order');
    const valid = (value,min,max,otherwise) => Number.isFinite(value) && value>=min && value<=max ? value : otherwise;
    let routeMap, drawing, currentLegs, currentPoints;
    const duration = seconds => {
        const minutes = seconds>0 ? Math.max(1,Math.round(seconds/60)) : 0;
        return (minutes>=60 ? Math.floor(minutes/60)+' ó ' : '') + minutes%60+' perc';
    };

    function syncHome() {
        home.replaceChildren(new Option('Nincs külön hazautazás',''));
        const choices = new Map();
        if (plan.home) choices.set(plan.home.id,plan.home);
        for (const p of [...plan.stops,...places]) if (!choices.has(p.id)) choices.set(p.id,p);
        for (const [id,p] of choices) home.add(new Option([p.name,p.city].filter(Boolean).join(' · '),id));
        if (map) home.add(new Option('A térkép jelenlegi közepe','map-center'));
        home.value = plan.home?.id || '';
        $('plan-home-note').textContent = plan.home ? 'Hazaút · '+plan.home.name+' · '+
            plan.home.lat.toFixed(5)+', '+plan.home.lng.toFixed(5)+' · Helyi mentés' :
            'A kiválasztott helyet a terv végéhez adjuk. Csak ebben a böngészőben mentjük.';
        home.onchange = () => {
            if (home.value==='map-center') {
                const {lat,lng} = map.getCenter().wrap();
                plan.home = stop({id:'home-'+Date.now(),name:'Otthon',lat,lng,category:'city'});
            } else plan.home = home.value ? stop(choices.get(home.value)) : null;
            if (plan.home) plan.round = false;
            savePlan();
            render();
        };
    }

    function estimate() {
        show('plan-estimate',!!currentLegs);
        if (!currentLegs) return;
        const metres = currentLegs.reduce((sum,leg)=>sum+leg.meters,0);
        const seconds = currentLegs.reduce((sum,leg)=>sum+leg.seconds,0);
        $('plan-time').textContent = duration(seconds);
        const litres = metres/100000*plan.usage;
        $('plan-litres').textContent = usage.validity.valid ? number.format(litres)+' l' : '–';
        $('plan-cost').textContent = usage.validity.valid && price.validity.valid ?
            Math.round(litres*plan.price).toLocaleString('hu-HU')+' Ft' : '–';
    }

    function drawRoute() {
        if (viewMap.getAttribute('aria-expanded')!=='true' || !currentLegs || !window.L) {
            show('plan-map',false);
            show('plan-key',false);
            return;
        }
        show('plan-map',true);
        show('plan-key',currentPoints.length>plan.stops.length);
        if (!routeMap) {
            routeMap = L.map('plan-map',{scrollWheelZoom:false, attributionControl:false});
            L.control.attribution({prefix:false}).addTo(routeMap);
            L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
                maxZoom:19, attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            }).addTo(routeMap);
            drawing = L.layerGroup().addTo(routeMap);
        }
        drawing.clearLayers();
        routeMap.invalidateSize({animate:false});
        const bounds = L.latLngBounds([]);
        for (const [i,leg] of currentLegs.entries()) {
            const returning = i===plan.stops.length-1;
            const line = L.polyline(leg.path,{color:returning ? '#6235aa' : '#126e56',
                dashArray:returning ? '8 7' : null, weight:5,interactive:false});
            L.polyline(leg.path,{color:'white',weight:9,opacity:returning ? .3 : .9,interactive:false}).addTo(drawing);
            line.addTo(drawing);
            bounds.extend(line.getBounds());
        }
        currentPoints.forEach((point,i)=>{
            if (i===plan.stops.length && (plan.round || point.id===plan.stops[0].id)) return;
            const symbol = el('span','',i===plan.stops.length ? '⌂' : i+1);
            const icon = L.divIcon({className:'plan-marker',html:symbol,iconSize:[30,30],iconAnchor:[15,15]});
            L.marker(point,{icon,title:point.name}).bindTooltip(el('span','',point.name)).addTo(drawing);
            bounds.extend(point);
        });
        routeMap.fitBounds(bounds,{padding:[26,26],maxZoom:16,animate:false});
    }

    viewMap.onclick = () => {
        const expand = viewMap.getAttribute('aria-expanded')!=='true';
        viewMap.setAttribute('aria-expanded',expand);
        viewMap.textContent = expand ? 'Térkép bezárása' : 'Útvonal a térképen';
        drawRoute();
        if (expand) $('plan-map').scrollIntoView({block:'nearest'});
    };

    function proposal(solution) {
        if (!solution) {
            orderInfo.textContent = 'Nem találtunk minden megállót összekötő útvonalat.';
            return;
        }
        const {order,before,after,exact} = solution;
        if (order.every((v,i)=>v===i)) {
            orderInfo.textContent = exact ? 'A jelenlegi sorrend már a legrövidebb.' : 'Nem találtunk rövidebb sorrendet.';
            return;
        }
        const next = order.map(i=>plan.stops[i]);
        const label = Number.isFinite(before) ? distance(before-after)+' megtakarítás' : 'Összefüggő útvonal';
        const apply = el('button','primary','Sorrend elfogadása');
        const cancel = el('button','','Mégse');
        apply.onclick = () => {
            plan.stops = next;
            savePlan();
            render();
        };
        cancel.onclick = () => orderInfo.replaceChildren();
        const note = el('div','muted','Az első megálló változatlan. Az időpontok a helyszínekkel együtt mozognak, ezért ellenőrizd őket.');
        orderInfo.replaceChildren(el('strong','',label+' · '+distance(after)),
            el('div','',next.map(p=>p.name).join(' → ')),note,apply,cancel);
    }

    function calculate(payload,success,failed) {
        const id = ++request;
        clearTimeout(timer);
        function fail() {
            if (id!==request || !dialog.open) return;
            clearTimeout(timer);
            worker?.terminate();
            worker = null;
            failed();
        }
        try {
            worker ??= new Worker('./routing.js');
            worker.onerror = fail;
            worker.onmessage = ({data}) => {
                if (id!==request || data.id!==id || !dialog.open) return;
                clearTimeout(timer);
                if (data.error) return fail();
                success(data);
            };
            timer = setTimeout(fail,60000);
            worker.postMessage({id,...payload});
        } catch { fail(); }
    }

    const coords = ({lat,lng})=>({lat,lng});
    optimise.onclick = () => {
        const count = plan.stops.length;
        optimise.disabled = true;
        orderInfo.textContent = 'A lehetséges sorrendek összehasonlítása…';
        const points = plan.stops.map(coords);
        if (plan.home) points.push(coords(plan.home));
        const finish = plan.home ? count : plan.round ? 0 : null;
        calculate({optimise:{count,points,finish}},data=>{
            optimise.disabled = false;
            proposal(data.solution);
        },()=>{
            optimise.disabled = false;
            orderInfo.textContent = 'Az összehasonlítás sikertelen. A sorrend nem változott.';
        });
    };

    function stop(p) {
        const {id, name, city, lat, lng, category} = clean(p);
        return {id,name,city,lat,lng,category,time:/^([01]\d|2[0-3]):[0-5]\d$/.test(p.time) ? p.time : ''};
    }

    try {
        const stored = localStorage.getItem(key);
        if (stored) {
            const saved = JSON.parse(stored);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(saved.date) || !Array.isArray(saved.stops)) throw Error();
            plan = {date:saved.date, round:!saved.home && saved.round===true, stops:saved.stops.map(stop),
                home:saved.home ? stop(saved.home) : null, usage:valid(saved.usage,.1,100,7),
                price:valid(saved.price,1,10000,600)};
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
        box.append(actions,facilities.button(p));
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
        request++;
        clearTimeout(timer);
        const count = plan.stops.length;
        const points = plan.stops.slice();
        if (count && plan.home) points.push(plan.home);
        else if (count>1 && plan.round) points.push(points[0]);
        currentPoints = points;
        currentLegs = null;
        estimate();
        drawRoute();
        orderInfo.replaceChildren();
        const total = $('plan-total');
        const caption = $('plan-caption');
        show('plan-retry',false);
        show('plan-tools',points.length>1);
        show('plan-note',points.length>1);
        show('plan-optimise',count>=3 && count<=40);
        show('plan-view',!!window.L);
        viewMap.disabled = optimise.disabled = true;
        $('plan-fallback').textContent = count>40 ? 'A sorrendjavaslat legfeljebb 40 megállóval használható.' : '';
        links(points);
        caption.textContent = count + ' megálló' + (count && plan.home ? ' + hazaút' : '');
        if (points.length<2) {
            total.textContent = count ? 'Indulási pont' : 'Új kirándulás';
            return;
        }
        const legs = list.querySelectorAll('.plan-leg');
        total.textContent = 'Számítás…';
        for (const leg of legs) leg.textContent = 'Útkeresés…';
        function failed() {
            total.textContent = 'Nincs távolságadat';
            for (const leg of legs) leg.textContent = 'Úthálózat nem elérhető';
            show('plan-retry',true);
        }
        calculate({itinerary:points.map(coords)},data=>{
            if (data.legs?.length!==legs.length) return failed();
            optimise.disabled = false;
            let sum = 0;
            data.legs.forEach((value,i)=>{
                const prefix = i!==count-1 ? '' : plan.home ? 'Haza · '+plan.home.name+' · ' : 'Vissza az első megállóhoz · ';
                legs[i].textContent = prefix + (value ? 'Autóval kb. '+distance(value.meters)+' · '+duration(value.seconds) : 'Ismeretlen úthossz');
                if (value) sum += value.meters;
            });
            if (data.legs.some(leg=>!leg)) {
                total.textContent = 'Hiányos útvonal';
                return;
            }
            total.textContent = 'Kb. ' + distance(sum);
            currentLegs = data.legs;
            viewMap.disabled = false;
            if (currentLegs.some(leg=>leg.fallback))
                $('plan-fallback').textContent = 'Hiányzó sebességadatok miatt 45 km/h átlaggal számoltunk.';
            estimate();
            drawRoute();
        },failed);
    }

    function render() {
        $('plan-date').value = plan.date;
        $('plan-round').checked = plan.round;
        $('plan-round').disabled = plan.stops.length < 2;
        show('plan-reset',!readable || !!plan.home || plan.stops.length > 0);
        usage.value = plan.usage;
        price.value = plan.price;
        syncHome();
        list.replaceChildren(...plan.stops.map(card));
        if (!plan.stops.length || (plan.stops.length===1 && !plan.home)) list.append(el('div','empty',plan.stops.length
            ? 'Adj hozzá még egy megállót az útvonalhoz.'
            : 'Keresd meg az első megállót, vagy válassz a bakancslistáról.'));
        else if (plan.round || plan.home) list.append(el('div','plan-leg'));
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
    $('plan-round').onchange = e => {
        plan.round = e.target.checked;
        if (plan.round) plan.home = null;
        savePlan();
        render();
    };
    for (const [field,prop] of [[usage,'usage'],[price,'price']]) {
        field.oninput = () => {
            if (field.validity.valid) {
                plan[prop] = field.valueAsNumber;
                savePlan();
            }
            estimate();
        };
        field.onblur = () => { field.value = plan[prop]; estimate(); };
    }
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
        routeMap?.remove();
        routeMap = drawing = currentLegs = currentPoints = null;
        viewMap.setAttribute('aria-expanded','false');
        viewMap.textContent = 'Útvonal a térképen';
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
