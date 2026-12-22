'use strict';

const weather = (() => {
    const cache = new Map();
    const dayName = new Intl.DateTimeFormat('hu-HU',{weekday:'long', timeZone:'Europe/Budapest'});
    const dialog = $('weather');
    const body = $('weather-body');
    let active;

    function condition(code, day = true) {
        if (code === 0) return [day ? 'sun' : 'moon', day ? 'Derült' : 'Tiszta ég'];
        if ([1,2].includes(code)) return ['partly', 'Változóan felhős'];
        if (code === 3) return ['cloud', 'Borult'];
        if ([45,48].includes(code)) return ['fog', 'Ködös'];
        if ([51,53,55].includes(code)) return ['rain', 'Szitálás'];
        if ([56,57,66,67].includes(code)) return ['rain', 'Ónos eső'];
        if ([61,63,65].includes(code)) return ['rain', 'Eső'];
        if ([71,73,75,77,85,86].includes(code)) return ['snow', 'Havazás'];
        if ([80,81,82].includes(code)) return ['rain', 'Zápor'];
        if ([95,96,99].includes(code)) return ['storm', 'Zivatar'];
        return ['cloud','Nincs adat'];
    }

    function icon(type) {
        const node = el('span','sky-icon sky-type-' + type);
        node.setAttribute('aria-hidden','true');
        if (['sun','partly','moon'].includes(type)) node.append(el('i','sky-sun'));
        if (!['sun','moon'].includes(type)) node.append(el('i','sky-cloud'));
        const marks = {rain:'╱ ╱ ╱',snow:'• • •',fog:'━━',storm:'ϟ'};
        if (marks[type]) node.append(el('i','sky-marks',marks[type]));
        return node;
    }

    const temp = t => Number.isFinite(t) ? Math.round(t) + '°' : '–';
    function render(data) {
        const {current, daily} = data;
        const [type, label] = condition(current.weather_code, current.is_day === 1);
        const now = el('div','weather-now');
        const status = el('div');
        status.append(el('strong','',temp(current.temperature_2m) + 'C'), el('div','',label));
        const wind = el('div','weather-wind');
        wind.append(el('div','', 'Szél'),el('strong','', Number.isFinite(current.wind_speed_10m)
            ? Math.round(current.wind_speed_10m) + ' km/h' : '–'));
        now.append(icon(type),status,wind);
        const list = el('div','forecast');
        daily.time.slice(0,7).forEach((date,i) => {
            const row = el('div','forecast-day');
            const [type, description] = condition(daily.weather_code[i]);
            const day = i === 0 ? 'Ma' : i === 1 ? 'Holnap' : dayName.format(new Date(date+'T12:00Z'));
            const info = el('div');
            info.append(el('strong','',day), el('small','muted',description));
            const chance = daily.precipitation_probability_max[i];
            const rain = el('span','weather-rain', Number.isFinite(chance) ? chance+'%' : '–');
            rain.prepend(mapIcon('drop'));
            rain.title = 'Csapadék esélye';
            row.append(icon(type),info,rain,el('span','muted',temp(daily.temperature_2m_min[i])),
                el('strong','',temp(daily.temperature_2m_max[i])));
            list.append(row);
        });
        body.replaceChildren(now, el('div','weather-key muted','Csapadék esélye · Minimum / maximum'), list,
            el('div','muted','Frissítve ' + current.time.replace('T',' ') + ' · magyar idő szerint'));
    }

    async function forecast(place,signal) {
        const params = new URLSearchParams({
            latitude:place.lat.toFixed(2), longitude:place.lng.toFixed(2),
            current:'temperature_2m,weather_code,is_day,wind_speed_10m',
            daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
            timezone:'Europe/Budapest', forecast_days:7
        });
        const key = params.toString();
        const cached = cache.get(key);
        if (cached && Date.now() - cached.at < 900000) return cached.data;
        const response = await fetch('https://api.open-meteo.com/v1/forecast?' + key, {
            signal, credentials:'omit', referrerPolicy:'no-referrer'
        });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!Number.isFinite(data.current?.temperature_2m) || typeof data.current.time!=='string' ||
            !['time','weather_code','temperature_2m_min','temperature_2m_max','precipitation_probability_max']
                .every(k=>Array.isArray(data.daily?.[k]) && data.daily[k].length)) throw Error();
        if (cache.size >= 50) cache.delete(cache.keys().next().value);
        cache.set(key,{data, at:Date.now()});
        return data;
    }

    async function open(place) {
        active?.abort();
        const controller = new AbortController();
        active = controller;
        $('weather-title').textContent = place.name;
        $('weather-city').textContent = place.city || '';
        body.replaceChildren(el('p','muted','Előrejelzés betöltése…'));
        if (!dialog.open) dialog.showModal();
        dialog.scrollTop = 0;
        const timeout = setTimeout(() => controller.abort(), 10000);
        try {
            const data = await forecast(place,controller.signal);
            if (active === controller && dialog.open) render(data);
        } catch {
            if (active !== controller || !dialog.open) return;
            const retry = el('button','', 'Újrapróbálás');
            retry.onclick = () => open(place);
            body.replaceChildren(el('p','muted','Az előrejelzés most nem érhető el.'),retry);
        } finally {
            clearTimeout(timeout);
        }
    }

    dialog.addEventListener('close', () => {
        if (dialog.open) return;
        active?.abort();
        active = null;
        body.replaceChildren();
    });
    function button(place) {
        const control = el('button','weather-open');
        control.type = 'button';
        control.setAttribute('aria-haspopup','dialog');
        control.title = 'Előrejelzés az Open-Meteótól a cél kerekített koordinátáival';
        control.append(icon('partly'), 'Időjárás');
        control.onclick = () => open(place);
        return control;
    }
    return {button,forecast};
})();

function destinationTools(p) {
    const tools = el('div','destination-tools');
    tools.append(weather.button(p), planner.button(p));
    return tools;
}
