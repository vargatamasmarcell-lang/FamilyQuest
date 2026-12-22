'use strict';

// Saját, közös 24 × 24-es rajzok a térképhez, a szűrőkhöz és az adatlapokhoz.
const mapPaths = {
    all: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    favorites: 'M12 21 3.8 13A5.7 5.7 0 0 1 12 5a5.7 5.7 0 0 1 8.2 8z',
    zoo: 'M7 14q5-9 10 0c5 7 0 8-5 6-5 2-10 1-5-6Z M2 9a1.6 2 0 1 0 3.2 0A1.6 2 0 1 0 2 9M7 5a1.6 2 0 1 0 3.2 0A1.6 2 0 1 0 7 5M14 5a1.6 2 0 1 0 3.2 0A1.6 2 0 1 0 14 5M19 9a1.6 2 0 1 0 3.2 0A1.6 2 0 1 0 19 9',
    castle: 'M3 21V4h3v3h3V4h2v6h2V4h2v3h3V4h3v17H3ZM10 21v-4a2 2 0 0 1 4 0v4M7 12v1m10-1v1',
    food: 'M4 3v6q0 3 4 3t4-3V3M8 3v18M20 21V3c-3 1-4 5-4 10h4',
    museum: 'M2 9 12 3l10 6H2ZM5 12v6m5-6v6m4-6v6m5-6v6M3 21h18',
    nature: 'm12 2-6 8h3l-6 8h18l-6-8h3L12 2ZM12 18v4',
    play: 'M2 21 7 4h10l5 17M9 4v11m6-11v11M7 15h10v3H7z',
    park: 'M4 10a8 8 0 1 0 16 0 8 8 0 1 0-16 0ZM6 22l6-12 6 12M4 10h16M8 3l4 7 4-7M5 22h14',
    water: 'M5 13V5a2 2 0 0 1 4 0m4 8V5a2 2 0 0 1 4 0M5 8h8m-8 4h8M2 16q2 2 5 0t5 0 5 0 5 0M2 20q2 2 5 0t5 0 5 0 5 0',
    hotel: 'M2 5v15m20 0v-7q0-4-4-4h-6v6M2 15h20M5 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
    sport: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0ZM3 12h18m-9 0v9m-8-7q6 0 6 6m10-6q-6 0-6 6',
    city: 'M2 21h20M4 21V8h7v13m0-16 8-3v19M7.5 12v1m0 3v1M15 8v1m0 3v1m0 3v1',
    flag: 'M5 22V3m0 1c6-5 9 5 16 0v11c-7 5-10-5-16 0',
    pin: 'M12 22S4 15 4 10a8 8 0 0 1 16 0c0 5-8 12-8 12ZM9 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
    layers: 'm2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
    down: 'm6 9 6 6 6-6',
    expand: 'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
    shrink: 'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5',
    plus: 'M5 12h14M12 5v14', minus: 'M5 12h14', close: 'M6 6l12 12M18 6 6 18',
    gps: 'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0ZM12 1v3m0 16v3M1 12h3m16 0h3M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
    fit: 'm2 6 7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15m6-12v15',
    drop: 'M12 2C10 6 5 10 5 15a7 7 0 0 0 14 0C19 10 14 6 12 2Z',
    up: 'm6 15 6-6 6 6',
    plan: 'M8 3v4m8-4v4M3 10h18M4 5h16q1 0 1 1v14H3V6q0-1 1-1ZM8 15l3 2 5-4',
    car: 'M3 17V11L6 5H18L21 11V17ZM3 11H21M6 14H8M16 14H18M5 17V20M19 17V20',
    sliders: 'M3 6h3m5 0h10M3 18h10m5 0h3M6 6a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M13 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
    info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6M12 7v.5',
    parking: 'M6 3h12q3 0 3 3v12q0 3-3 3H6q-3 0-3-3V6q0-3 3-3ZM10 17V7h3a3 3 0 0 1 0 6h-3',
    toilet: 'M6 3a1.7 1.7 0 1 0 0 3.4A1.7 1.7 0 1 0 6 3M3 14V9h6v5M5 14v7M7 14v7M18 3a1.7 1.7 0 1 0 0 3.4A1.7 1.7 0 1 0 18 3M16 9l-2 7h8l-2-7zM17 16v5m2-5v5',
    baby: 'M3 13a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 4c-4 0-3 6 0 4M9 12v1m6-1v1m-5 3q2 2 4 0',
    accessible: 'M12 3a2 2 0 1 0 0 4 2 2 0 1 0 0-4M10 6l1 7h6l3 6h2M11 10h5M7 10a6 6 0 1 0 8 7',
    ticket: 'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4ZM15 5v2m0 4v2m0 4v2',
    external: 'M6 18 18 6M7 6h11v11',
    check: 'm4 12 5 5L20 6'
};

function mapIcon(key) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns,'svg');
    svg.setAttribute('class','map-icon');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    const path = document.createElementNS(ns,'path');
    path.setAttribute('d',mapPaths[key] || mapPaths.pin);
    svg.append(path);
    return svg;
}

function categoryIcon(key, cls = '') {
    const icon = el('span','category-icon ' + cls);
    if (C[key]) icon.style.setProperty('--category',C[key][2]);
    icon.append(mapIcon(key));
    return icon;
}

function categoryLabel(key, label, tag = 'span') {
    const node = el(tag, 'category-label');
    node.append(categoryIcon(key), label);
    return node;
}

function setupMapControls(map) {
    const frame = $('map-frame');
    const expand = $('expand-map');
    const zoomIn = $('zoom-in');
    const zoomOut = $('zoom-out');
    const picker = $('style-picker');
    const trigger = $('map-layer');
    const styles = $('map-styles');
    $('map-tools').hidden = false;
    $('pick').prepend(mapIcon('pin'));
    $('gps').prepend(mapIcon('gps'));
    $('frame-fit').append(mapIcon('fit'));
    $('frame-fit').onclick = () => $('fit').click();
    zoomIn.append(mapIcon('plus'));
    zoomOut.append(mapIcon('minus'));
    zoomIn.onclick = () => map.zoomIn();
    zoomOut.onclick = () => map.zoomOut();
    function syncZoom() {
        zoomIn.disabled = map.getZoom() >= map.getMaxZoom();
        zoomOut.disabled = map.getZoom() <= map.getMinZoom();
    }
    map.on('zoomend',syncZoom);
    syncZoom();

    trigger.prepend(mapIcon('layers'));
    trigger.append(mapIcon('down'));
    styles.querySelectorAll('button').forEach(button => button.append(mapIcon('check')));
    function showPicker(visible) {
        styles.hidden = !visible;
        trigger.setAttribute('aria-expanded',String(visible));
    }
    trigger.onclick = () => showPicker(styles.hidden);
    styles.addEventListener('click', event => {
        if (event.target.closest('button')) {
            showPicker(false);
            trigger.focus({preventScroll:true});
        }
    });
    document.addEventListener('pointerdown', e => {
        if (!picker.contains(e.target)) showPicker(false);
    });
    picker.addEventListener('focusout', e => {
        if (e.relatedTarget && !picker.contains(e.relatedTarget)) showPicker(false);
    });

    for (const button of frame.querySelectorAll('button[aria-label]')) {
        button.title = button.getAttribute('aria-label');
    }
    function fillScreen(active) {
        if (active !== frame.classList.contains('expanded')) map.fire('dismissplace');
        frame.classList.toggle('expanded',active);
        document.body.classList.toggle('map-expanded',active);
        expand.setAttribute('aria-pressed',String(active));
        expand.setAttribute('aria-label',active ? 'Kilépés a teljes képernyőből' : 'Teljes képernyő');
        expand.title = expand.getAttribute('aria-label');
        expand.replaceChildren(mapIcon(active ? 'shrink' : 'expand'));
        requestAnimationFrame(() => map.invalidateSize({animate:false}));
    }
    fillScreen(false);
    expand.onclick = () => {
        if (frame.classList.contains('expanded')) {
            if (document.fullscreenElement === frame) document.exitFullscreen();
            else fillScreen(false);
        } else {
            // iOS-en és beágyazott nézetben a teljes ablakot kitöltő CSS is elegendő.
            fillScreen(true);
            frame.requestFullscreen?.().catch(() => {});
        }
    };
    document.addEventListener('fullscreenchange', () => fillScreen(document.fullscreenElement === frame));
    // A billentyűzetes fókusz a CSS-es teljes ablakos nézetben is maradjon a térképen.
    document.addEventListener('focusin', e => {
        if (frame.classList.contains('expanded') && !frame.contains(e.target) && !e.target.closest('dialog')) {
            expand.focus({preventScroll:true});
        }
    });
    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
        if (!styles.hidden) {
            showPicker(false);
            trigger.focus({preventScroll:true});
        } else if (frame.classList.contains('expanded')) expand.click();
    });
    if (window.ResizeObserver) new ResizeObserver(() => {
        if (frame.clientWidth) map.invalidateSize({animate:false});
    }).observe(frame);
}
