'use strict';

(() => {
    if (!map) return;
    const styles = {liberty:'Liberty', bright:'Bright'};
    const storageKey = 'familyquest.mapStyle';
    const osm = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
    const credit = '<a href="https://openfreemap.org/">OpenFreeMap</a> · ' +
        '<a href="https://openmaptiles.org/">OpenMapTiles</a> · ' + osm;
    const frame = $('map-frame');
    const choices = $('map-styles').querySelectorAll('button');
    let choice = 'liberty';
    let vector, raster, timer;
    try {
        const saved = localStorage.getItem(storageKey);
        if (Object.hasOwn(styles,saved)) choice = saved;
    } catch { /* A térkép tiltott tárhely mellett is működik. */ }

    map.attributionControl.setPrefix(false);
    function display(state) {
        frame.dataset.basemap = state;
        const fallback = state === 'osm';
        const label = fallback ? 'OSM' : styles[choice];
        $('style-name').textContent = label;
        $('map-layer').setAttribute('aria-label','Térképstílus, ' + (fallback ? 'OpenStreetMap' : label));
        $('map-status').textContent = fallback ? 'Az OpenFreeMap nem érhető el. Az OpenStreetMap látható.' :
            state === 'loading' ? 'A térkép betöltése…' : '';
        $('style-note').textContent = fallback ? 'Most az OpenStreetMap látható. Újrapróbáláshoz válassz stílust.' : '';
        for (const button of choices) {
            button.setAttribute('aria-pressed',String(!fallback && button.dataset.style === choice));
        }
    }

    function useRaster() {
        clearTimeout(timer);
        if (vector) {
            const previous = vector;
            vector = null;
            previous.remove();
            map.attributionControl.removeAttribution(credit);
        }
        if (!raster) {
            raster = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                {attribution:osm,maxZoom:19}).addTo(map);
            notify('Az OpenFreeMap nem érhető el. Átváltottunk OpenStreetMapre.');
        }
        display('osm');
    }

    function createVector() {
        // A WebGL-környezet létrehozása már az onAdd közben meghiúsulhat.
        const Layer = L.MaplibreGL.extend({
            onRemove(target) {
                if (this.getMaplibreMap()) L.MaplibreGL.prototype.onRemove.call(this,target);
                else this.getContainer()?.remove();
            }
        });
        const layer = new Layer({
            style:null, attributionControl:false, interactive:false,
            padding:0.1, pixelRatio:Math.min(devicePixelRatio,2)
        });
        vector = layer;
        layer.addTo(map);
        map.attributionControl.addAttribution(credit);
        const gl = layer.getMaplibreMap();
        const fail = () => queueMicrotask(() => {
            if (vector === layer) useRaster();
        });
        gl.on('webglcontextlost',fail);
        gl.on('error', event => {
            if (event.error?.name !== 'AbortError') fail();
        });
        gl.on('idle', () => {
            if (vector !== layer || !gl.isStyleLoaded()) return;
            clearTimeout(timer);
            if (raster) {
                raster.remove();
                raster = null;
            }
            display(choice);
        });
    }

    function applyStyle() {
        if (!window.maplibregl || !L.MaplibreGL) return useRaster();
        display('loading');
        clearTimeout(timer);
        timer = setTimeout(useRaster, 18000);
        try {
            if (!vector) createVector();
            vector.getMaplibreMap().setStyle('https://tiles.openfreemap.org/styles/' + choice, {diff:false});
        } catch {
            useRaster();
        }
    }

    for (const button of choices) {
        button.onclick = () => {
            const style = button.dataset.style;
            if (!Object.hasOwn(styles,style) || frame.dataset.basemap === style) return;
            choice = style;
            try { localStorage.setItem(storageKey,style); } catch { /* Csak erre a megnyitásra. */ }
            applyStyle();
        };
    }
    // A Leaflet illesztője csak sikeres térképindítás után futhat.
    import('./vendor/leaflet-maplibre-gl.js').then(applyStyle, useRaster);
})();
