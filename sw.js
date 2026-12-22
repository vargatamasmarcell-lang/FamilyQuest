'use strict';
const CACHE='familyquest-shell-v9-7';
const SHELL=[
    './','./index.html','./style.css','./app.js','./adventure.js','./routing.js','./adventure.css','./weather.js','./weather.css','./planner.js','./planner.css','./map-ui.js','./basemap.js','./map.css','./counties.js','./counties.css','./geo/mini.svg',
    './vendor/leaflet.js','./vendor/leaflet.css','./vendor/maplibre-gl.js',
    './vendor/maplibre-gl.css','./vendor/leaflet-maplibre-gl.js',
    './auth.js','./sync.js','./supabase-config.js','./vendor/supabase-auth.min.js','./discovery.js','./facilities.js','./vendor/supercluster.min.js','./manifest.webmanifest','./icons/icon.svg','./icons/icon-192.png','./icons/icon-512.png'];
// A nagyobb GeoJSON csak az első használat után kerüljön a gyorsítótárba.
const ASSETS = [...SHELL,'./geo/counties.geojson'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('familyquest-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;const allowed=ASSETS.some(path=>new URL(path,self.registration.scope).href===e.request.url);if(!allowed&&e.request.mode!=='navigate')return;e.respondWith(fetch(e.request).then(response=>{if(response.ok&&allowed){const copy=response.clone();caches.open(CACHE).then(c=>c.put(e.request,copy)).catch(()=>{})}return response}).catch(async()=>await caches.match(e.request)||(e.request.mode==='navigate'?await caches.match('./index.html'):Response.error())))});
