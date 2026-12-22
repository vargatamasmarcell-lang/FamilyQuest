'use strict';

// Az OSM-adatok nem kerülnek a családi naplóba. A korábbi mentéseket azonosító alapján keressük ki.
const facilities = (() => {
    const dialog = $('facilities');
    const site = $('facility-site');
    const around = $('facility-nearby');
    const access = {yes:'Van', no:'Nincs', customers:'Csak vendégeknek', private:'Magánhasználat'};
    const wheelchair = {yes:'Igen', designated:'Igen', limited:'Részben', no:'Nem'};
    const dogs = {yes:'Bevihető', permissive:'Bevihető', leashed:'Csak pórázon', no:'Nem vihető be',
        outside:'Csak kültéren', unleashed:'Póráz nélkül is', designated:'Kijelölt kutyás hely'};
    const changing = {female_toilet:'Női mosdó', male_toilet:'Férfimosdó', unisex_toilet:'Közös mosdó',
        wheelchair_toilet:'Akadálymentes mosdó', dedicated_room:'Külön helyiség'};
    let lookup, indexRequest;

    function label(dict,key) {
        return Object.hasOwn(dict,key) ? dict[key] : '';
    }

    function hours(text) {
        const days = {Mo:'H', Tu:'K', We:'Sze', Th:'Cs', Fr:'P', Sa:'Szo', Su:'V', PH:'ünnepnap', off:'zárva'};
        return text==='24/7' ? 'Éjjel-nappal' :
            text?.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH|off)\b/g,token=>days[token]);
    }

    function fee(value,conditional) {
        if (conditional) return 'Feltételes díj';
        if (value==='no') return 'Ingyenes';
        if (value==='yes') return 'Fizetős';
        if (/^\d+(?:[.,]\d+)? (?:HUF|Ft|EUR)$/i.test(value)) return value;
        return '';
    }

    function amenities(tags) {
        const toilet = tags.toilets==='no' ? 'no' : tags['toilets:access'] || tags.toilets;
        const wcAccess = tags['toilets:wheelchair'];
        const wc = label(access,toilet) || (toilet==='unisex' || ['yes','limited','designated'].includes(wcAccess) ? 'Van' : '');
        const change = tags.changing_table || tags.diaper;
        const parking = tags.parking;
        const charge = fee(tags.fee,tags['fee:conditional']);
        const price = tags.charge && !tags['fee:conditional'] && tags.fee!=='no' ? tags.charge : '';
        return [
            ['parking','Parkolás', label(access,parking) || label({surface:'Felszíni',underground:'Mélygarázs',
                'multi-storey':'Parkolóház',street_side:'Utcai',limited:'Korlátozott'},parking) ||
                (tags['parking:fee'] ? 'Van' : ''), parking!=='no' && fee(tags['parking:fee'])],
            ['toilet','Mosdó',wc, toilet!=='no' && [fee(tags['toilets:fee']),
                label(wheelchair,wcAccess) && 'Akadálymentes mosdó · '+label(wheelchair,wcAccess)].filter(Boolean).join(' · ')],
            ['baby','Pelenkázó',label(access,change),change==='yes' && label(changing,tags['changing_table:location'])],
            ['accessible','Akadálymentes',label(wheelchair,tags.wheelchair),tags['wheelchair:description:hu']],
            ['zoo','Kutyával',tags['dog:conditional'] ? 'Feltételekkel' : label(dogs,tags.dog),tags['dog:conditional']],
            ['ticket','Belépés',charge || (price ? 'Fizetős' : ''),price || tags['fee:conditional']]
        ];
    }

    function renderSite(record) {
        site.replaceChildren();
        const rows = amenities(record?.tags || {});
        if (!rows.some(([, ,value,note])=>value || note)) {
            site.append(el('p','muted',record ? 'Az OpenStreetMap nem jelöl helyszíni szolgáltatásokat ennél a helynél.' :
                'Ehhez a mentéshez nincs azonosított OpenStreetMap-adatlap.'));
        } else {
            const grid = el('dl','facility-grid');
            for (const [icon,title,value,note] of rows) {
                const row = el('div','facility-row');
                const name = el('dt');
                name.append(mapIcon(icon),title);
                const result = el('dd',value ? '' : 'muted',value || 'Nincs adat');
                row.append(name,result);
                if (note) row.append(el('dd','muted facility-extra',note));
                grid.append(row);
            }
            site.append(grid);
        }
        if (record?.hours) site.append(el('div','facility-hours','Nyitvatartás · '+hours(record.hours)));
        if (record?.url) site.append(source(record.url,'OpenStreetMap adatlap'));
    }

    function source(url,title) {
        const a = el('a','facility-link',title);
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.append(mapIcon('external'));
        return a;
    }

    async function loadIndex() {
        const controller = new AbortController();
        const timeout = setTimeout(()=>controller.abort(),20000);
        try {
            const response = await fetch('./data/nearby/services.json',{signal:controller.signal});
            if (!response.ok) throw Error();
            const groups = await response.json();
            for (const key of ['parking','toilets']) {
                const rows = groups[key];
                if (!Array.isArray(rows) || !rows.length || !rows.every(([lat,lng,ref,t],i)=>
                    Number.isFinite(lat) && Number.isFinite(lng) && (!i || lat>=rows[i-1][0]) &&
                    /^(node|way|relation)\/\d+$/.test(ref) && t && typeof t==='object')) throw Error();
            }
            return groups;
        } finally {
            clearTimeout(timeout);
        }
    }

    // A rendezett országos indexben csak a helyszínhez közeli sávot járjuk be.
    function nearest(p,rows,accept) {
        let start = 0, end = rows.length, best = null;
        while (start<end) {
            const mid = (start+end)>>1;
            if (rows[mid][0]<p.lat-.003) start = mid+1;
            else end = mid;
        }
        for (let i=start; i<rows.length && rows[i][0]<=p.lat+.003; i++) {
            const [lat,lng,ref,tags] = rows[i];
            if (Math.abs(lng-p.lng)>.005 || (accept && !accept(tags))) continue;
            const distance = straightLineDistance(p,{lat,lng});
            if (distance<=300 && (!best || distance<best.distance)) best = {distance,ref,tags};
        }
        return best;
    }

    const baby = tags => (tags.changing_table || tags.diaper)==='yes';
    function renderNearby(p,data) {
        around.replaceChildren();
        const car = nearest(p,data.parking);
        const wc = nearest(p,data.toilets);
        const table = nearest(p,data.toilets,baby);
        function showResult(found,title,icon) {
            if (!found) return;
            const {distance,ref,tags} = found;
            const link = source('https://www.openstreetmap.org/'+ref, '');
            link.classList.add('facility-result');
            const desc = el('span');
            const details = [fee(tags.fee,tags['fee:conditional']) || 'Díj ismeretlen',
                tags.wheelchair==='yes' && 'Akadálymentes', hours(tags.opening_hours)].filter(Boolean);
            desc.append(el('strong','',title),el('small','muted',details.join(' · ')));
            link.prepend(mapIcon(icon),desc,el('b','',distance<10 ? '< 10 m' : 'kb. '+Math.round(distance)+' m'));
            around.append(link);
        }
        showResult(car,'Parkoló','parking');
        showResult(wc,wc && baby(wc.tags) ? 'Mosdó pelenkázóval' : 'Mosdó','toilet');
        if (table && table.ref!==wc?.ref) showResult(table,'Mosdó pelenkázóval','baby');
        if (!car && !wc) around.append(el('p','muted','Nincs jelölt parkoló vagy mosdó 300 méteren belül.'));
    }

    function open(p) {
        $('facility-title').textContent = p.name;
        $('facility-town').textContent = [p.city,C[p.category][1]].filter(Boolean).join(' · ');
        if (!dialog.open) dialog.showModal();
        dialog.scrollTop = 0;
        function load(target,action) {
            const wait = el('span','muted','Betöltés…');
            target.replaceChildren(wait);
            action().then(render=>{
                if (dialog.open && wait.isConnected) render();
            }).catch(()=>{
                if (!dialog.open || !wait.isConnected) return;
                const retry = el('button','','Újrapróbálás');
                retry.onclick = ()=>load(target,action);
                target.replaceChildren(el('p','muted','Az adatok most nem érhetők el.'),retry);
            });
        }
        if (p.tags) renderSite(p);
        else if (!/^osm:(node|way|relation):\d+$/.test(p.id)) renderSite(null);
        else load(site,async()=>{
            const record = await lookup(p);
            return ()=>renderSite(record);
        });
        load(around,async()=>{
            indexRequest ??= loadIndex().catch(error=>{ indexRequest = null; throw error; });
            const data = await indexRequest;
            return ()=>renderNearby(p,data);
        });
    }

    function button(p) {
        const b = el('button','facility-open');
        b.type = 'button';
        b.setAttribute('aria-haspopup','dialog');
        b.append(mapIcon('info'),'Helyszíni tudnivalók',mapIcon('down'));
        b.onclick = ()=>open(p);
        return b;
    }

    return {button,setup:resolve=>{ lookup = resolve; }};
})();
