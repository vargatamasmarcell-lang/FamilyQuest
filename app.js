'use strict';
const $=id=>document.getElementById(id);
const C={zoo:['🐾','Állatkert / vadaspark','#36a85b'],food:['🍴','Étterem','#e88b36'],museum:['🏛️','Kiállítás / múzeum','#9d70e8'],nature:['🌲','Kirándulás','#2691d4'],play:['🛝','Játszótér','#eab42a'],park:['🎡','Élménypark','#e76cab'],water:['🏖️','Fürdő / strand','#2eb9b6'],hotel:['🏨','Szállás','#7e90e7'],sport:['🏎️','Sport / motorsport','#ee6667'],other:['📍','Egyéb','#8e9da5']};
C.castle = ['🏰', 'Vár / kastély', '#bd9863'];
const NAV=[['home','⌂','Főoldal'],['map','🗺','Térkép'],['experiences','▤','Élmények'],['wishlist','⚑','Bakancslista'],['stats','▥','Statisztika'],['settings','⚙','Beállítás']];
const KEY='familyquest.places.v1';let places=[],view='home',category='all',query='',favoriteOnly=false,editing=null,selected=null,picking=false,draft=null,photo='',photoBusy=false,photoGeneration=0,map=null,tiles=null,markers=null,street=false,toastTimer;
let drawDiscovery = () => {};
let cancelDiscoveryLoad = () => {};
function el(tag,cls,txt){const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n}
function show(id,yes){$(id).classList.toggle('hidden',!yes)}
function notify(msg){$('toast').textContent=msg;show('toast',true);clearTimeout(toastTimer);toastTimer=setTimeout(()=>show('toast',false),4200)}
function today(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
function uid(){return globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2)}
function safePhoto(s){return typeof s==='string'&&s.length<1500000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s)?s:''}
function clean(p){if(!p||typeof p!=='object'||typeof p.name!=='string'||!p.name.trim()||typeof p.lat!=='number'||typeof p.lng!=='number'||!Number.isFinite(p.lat)||!Number.isFinite(p.lng)||Math.abs(p.lat)>90||Math.abs(p.lng)>180)throw Error('Érvénytelen helyadat.');return {id:typeof p.id==='string'&&p.id?p.id:uid(),name:p.name.trim().slice(0,120),city:String(p.city||'').trim().slice(0,100),category:Object.hasOwn(C,p.category)?p.category:'other',status:p.status==='planned'?'planned':'visited',date:/^\d{4}-\d{2}-\d{2}$/.test(p.date||'')?p.date:'',rating:Math.max(0,Math.min(5,Math.round(Number(p.rating)||0))),lat:p.lat,lng:p.lng,notes:String(p.notes||'').slice(0,2000),favorite:p.favorite===true,photo:safePhoto(p.photo),demo:p.demo===true,created:Number.isFinite(p.created)?p.created:Date.now()}}
function parseBackup(raw){const a=JSON.parse(raw);const list=Array.isArray(a)?a:a.places;if(!Array.isArray(list))throw Error('Hibás mentés.');const next=list.map(clean);if(new Set(next.map(p=>p.id)).size!==next.length)throw Error('Ismétlődő azonosító.');return next}
let unreadable = false;
let originalBackup = null;
try {
    originalBackup = localStorage.getItem(KEY);
    if (originalBackup !== null) places = parseBackup(originalBackup);
    originalBackup = null;
} catch {
    unreadable = true;
    notify('A korábbi mentés nem olvasható. Használj JSON biztonsági mentést.');
}
function save(next, restoring=false) {
    if (unreadable && !restoring) {
        notify('A sérült mentést csak megerősített visszaállítással lehet felülírni.');
        return false;
    }
    try {
        localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
        notify('Mentési hiba: megtelt vagy nem elérhető a böngésző tárhelye.');
        return false;
    }
    unreadable = false;
    originalBackup = null;
    places = next;
    render();
    return true;
}
function themeMode(){return document.documentElement.dataset.theme}
try{if(localStorage.getItem('familyquest.theme')==='light')document.documentElement.dataset.theme='light'}catch(e){}
function setTiles() {
    if (!map) return;
    if (!tiles) tiles = L.tileLayer(
        'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        {
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            maxZoom: 19
        }
    ).addTo(map);

    map.getPane('tilePane').style.filter =
        themeMode() === 'dark' && !street
        ? 'invert(100%) hue-rotate(180deg) brightness(85%) contrast(90%)'
        : 'none';

    $('map-layer').textContent =
        street ? 'Sötét/világos térkép' : 'Utcai térkép';
}
function setTheme(){ $('theme').textContent=themeMode()==='light'?'☾':'☀';document.querySelector('meta[name=theme-color]').content=themeMode()==='light'?'#f4f7f2':'#101715';setTiles() }
$('theme').onclick=()=>{document.documentElement.dataset.theme=themeMode()==='dark'?'light':'dark';try{localStorage.setItem('familyquest.theme',themeMode())}catch(e){}setTheme()};
function initMap(){if(!window.L){$('map').textContent='A térkép most nem elérhető. Internetkapcsolat szükséges; a helyek koordinátákkal továbbra is menthetők.';return}map=L.map('map',{worldCopyJump:true}).setView([47.16,19.5],7);setTiles();markers=L.layerGroup().addTo(map);map.on('click',e=>{if(!picking)return;const data=draft||{},id=editing;resetPick();drawDiscovery();openEditor({...data,lat:e.latlng.lat.toFixed(6),lng:e.latlng.lng.toFixed(6)},id)})}
function resetPick(){picking=false;draft=null;if(map)map.getContainer().style.cursor='';$('map-note').textContent='A szaggatott keretű jelölők a tervezett helyek.';$('pick').textContent='📍 Hely kijelölése'}
function filtered(){return places.filter(p=>(category==='all'||p.category===category)&&(!query||[p.name,p.city,p.notes].some(s=>s.toLocaleLowerCase('hu').includes(query)))&&(!favoriteOnly||p.favorite)&&(view!=='wishlist'||p.status==='planned')&&(view!=='experiences'||p.status==='visited'))}
function sorted(a){return [...a].sort((a,b)=>(b.date||'').localeCompare(a.date||'')||b.created-a.created)}
function placeButton(p){const cat=C[p.category],b=el('button','place');b.type='button';b.onclick=()=>openDetail(p.id);if(p.photo){const img=el('img','symbol');img.src=p.photo;img.alt='';img.loading='lazy';b.append(img)}else b.append(el('span','symbol',cat[0]));const info=el('span');info.append(el('strong','',p.name+(p.favorite?' ♥':'')),el('span','sub',[p.city,cat[1],p.status==='planned'?'Bakancslista':p.date,p.demo?'Minta':null].filter(Boolean).join(' · ')));if(p.notes)info.append(el('span','notes',p.notes));b.append(info,el('span','rating',p.rating?'★ '+p.rating:''));return b}
function renderList(target,items,empty,cta=false){const root=$(target);root.replaceChildren();if(!items.length){const div=el('div','empty',empty);if(cta){const b=el('button','','＋ Új hely');b.onclick=()=>openEditor(view==='wishlist'?{status:'planned',date:''}:{});div.append(b)}root.append(div)}else items.forEach(p=>root.append(placeButton(p)))}
function renderNav(){for(const root of [$('desktop-nav'),$('mobile-nav')]){root.replaceChildren();for(const [id,icon,label] of NAV){const b=el('button','nav'+(view===id?' active':''));b.append(el('span','nav-icon',icon),el('span','',label));if(view===id)b.setAttribute('aria-current','page');b.onclick=()=>setView(id);root.append(b)}}}
function setView(v,opts={}){cancelDiscoveryLoad();view=v;category='all';query='';favoriteOnly=!!opts.favorite;$('search').value='';resetPick();editing=null;render();window.scrollTo({top:0,behavior:'auto'})}
function render(){const visited=places.filter(p=>p.status==='visited'),planned=places.filter(p=>p.status==='planned'),cities=new Set(visited.map(p=>p.city.toLocaleLowerCase('hu')).filter(Boolean));renderNav();const titles={home:['Üdv újra, Család! 👋','Minden közös kaland egy helyen.'],map:['Élménytérkép','Fedezd fel a már meglátogatott és tervezett helyeket.'],experiences:['Élményeink','A közös kalandok naplója.'],wishlist:['Bakancslista','A következő családi kalandok.'],stats:['Statisztikák','Így fedezitek fel a világot.'],settings:['Beállítások','Helyi adatok kezelése.']}[view];$('page-title').textContent=titles[0];$('page-subtitle').textContent=titles[1];
$('metrics').replaceChildren();for(const [icon,num,label,action] of [['📍',visited.length,'Meglátogatott hely',()=>setView('experiences')],['🏙️',cities.size,'Település',()=>setView('stats')],['🚩',planned.length,'Bakancslista',()=>setView('wishlist')],['♥',places.filter(p=>p.favorite).length,'Kedvenc',()=>setView('home',{favorite:true})]]){const card=el('button','metric'),info=el('span');card.onclick=action;info.append(el('strong','',num),el('span','muted',label));card.append(el('span','emoji',icon),info);$('metrics').append(card)}
$('filters').replaceChildren();for(const [key,c] of [['all',['','Összes']],...Object.entries(C)]){const b=el('button','chip'+(category===key?' active':''),[c[0],c[1]].filter(Boolean).join(' '));b.setAttribute('aria-pressed',String(category===key));b.onclick=()=>{category=key;render()};$('filters').append(b)}const fav=el('button','chip'+(favoriteOnly?' active':''),'♥ Kedvencek');fav.setAttribute('aria-pressed',String(favoriteOnly));fav.onclick=()=>{favoriteOnly=!favoriteOnly;render()};$('filters').prepend(fav);
show('dashboard',['home','map','experiences','wishlist'].includes(view));show('map-panel',view==='home'||view==='map');show('list-panel',view!=='map');show('lower',view==='home'||view==='stats');show('goals-panel',view==='home');show('settings',view==='settings');show('metrics',view!=='settings');show('filters',['home','map','experiences','wishlist'].includes(view));show('all-places',view==='home');show('search',['home','map','experiences','wishlist'].includes(view));$('dashboard').classList.toggle('single',view!=='home');$('lower').classList.toggle('single',view==='stats');
const items=filtered();$('list-title').textContent=view==='wishlist'?'Tervezett helyek':view==='experiences'?'Meglátogatott helyek':favoriteOnly?'Kedvenc helyek':'Legutóbbi élmények';renderList('places',view==='home'&&!favoriteOnly?sorted(items.filter(p=>p.status==='visited')).slice(0,5):sorted(items),'Nincs megjeleníthető hely. Adj hozzá egy új élményt!',true);renderList('goals',sorted(items.filter(p=>p.status==='planned')).slice(0,4),'Még nincs célpont a bakancslistán.');
$('bars').replaceChildren();for(const [key,c] of Object.entries(C)){const n=visited.filter(p=>p.category===key).length;if(!n)continue;const row=el('div','barrow'),track=el('div','track'),bar=el('div','bar');bar.style.width=(100*n/visited.length)+'%';bar.style.background=c[2];track.append(bar);row.append(el('span','',c[0]+' '+c[1]),track,el('span','',n));$('bars').append(row)}if(!visited.length)$('bars').append(el('p','muted','Az első látogatás után megjelennek a statisztikák.'));
$('achievements').replaceChildren();for(const [label,unlocked] of [['🧭 Első kaland',visited.length>=1],['🐾 Állatbarát',visited.filter(p=>p.category==='zoo').length>=3],['🍴 Ínyenc',visited.filter(p=>p.category==='food').length>=5],['🏆 Felfedező',cities.size>=10]])$('achievements').append(el('span','achievement'+(unlocked?'':' locked'),label+(unlocked?' ✓':' 🔒')));
if(markers){markers.clearLayers();for(const p of items){const c=C[p.category];const icon=L.divIcon({className:'custom-pin',html:'<div class="pin '+(p.status==='planned'?'planned':'')+'" style="--pin:'+c[2]+'"><span>'+c[0]+'</span></div>',iconSize:[34,34],iconAnchor:[17,34],popupAnchor:[0,-30]});const marker=L.marker([p.lat,p.lng],{icon,title:p.name});const popup=el('div');popup.append(el('strong','',p.name),el('div','',p.city||c[1]));const b=el('button','','Részletek');b.onclick=()=>openDetail(p.id);popup.append(b);marker.bindPopup(popup);markers.addLayer(marker)}if(view==='home'||view==='map')requestAnimationFrame(()=>map.invalidateSize())}
drawDiscovery();
}
function renderPhoto(){show('photo-preview',!!photo);if(photo)$('preview-img').src=photo;else $('preview-img').removeAttribute('src')}
function openEditor(p={},id=null){editing=id;const f=$('place-form');f.reset();photoGeneration++;photoBusy=false;$('save').disabled=false;$('form-error').textContent='';$('editor-title').textContent=id?'Hely szerkesztése':'Új hely hozzáadása';const values={name:'',city:'',category:'other',status:view==='wishlist'?'planned':'visited',date:view==='wishlist'?'':today(),rating:0,lat:'',lng:'',notes:'',favorite:false,...p};for(const [k,v] of Object.entries(values)){const input=f.elements.namedItem(k);if(input){if(input.type==='checkbox')input.checked=Boolean(v);else input.value=v}}photo=safePhoto(p.photo);renderPhoto();if(!$('editor').open)$('editor').showModal()}
function readDraft(){const f=$('place-form');return {...Object.fromEntries(new FormData(f)),favorite:f.elements.favorite.checked,photo}}
function startPick(data=null,id=null){if(!map){notify('A térkép nem elérhető. Add meg a koordinátákat.');return}if($('editor').open)$('editor').close();setView('map');draft=data;editing=id;picking=true;drawDiscovery();map.getContainer().style.cursor='crosshair';$('map-note').textContent='Kattints vagy koppints a kívánt helyre!';$('pick').textContent='✕ Kijelölés megszakítása';notify('Válassz helyet a térképen.')}
function openDetail(id){const p=places.find(x=>x.id===id);if(!p)return;selected=id;$('detail-title').textContent=C[p.category][0]+' '+p.name;const d=$('detail-content');d.replaceChildren();if(p.photo){const img=el('img','detail-image');img.src=p.photo;img.alt=p.name+' – saját fotó';d.append(img)}for(const [label,value] of [['Település',p.city],['Kategória',C[p.category][1]],['Állapot',p.status==='visited'?'Meglátogattuk':'Bakancslista'],['Dátum',p.date],['Értékelés',p.rating?'★'.repeat(p.rating):'Nincs'],['Kedvenc',p.favorite?'Igen':'Nem'],['Koordináták',p.lat.toFixed(5)+', '+p.lng.toFixed(5)],['Megjegyzés',p.notes],['Adat',p.demo?'Mintahely':'']]){if(!value)continue;const row=el('div','detail-row');row.append(el('div','muted',label),el('div','detail-notes',value));d.append(row)}const actions=el('div','button-row');const fav=el('button','',p.favorite?'♥ Kedvenc eltávolítása':'♡ Kedvencnek jelölés');fav.onclick=()=>{if(save(places.map(x=>x.id===id?{...x,favorite:!x.favorite}:x)))openDetail(id)};actions.append(fav);if(p.status==='planned'){const visited=el('button','primary','✓ Meglátogattuk');visited.onclick=()=>{if(save(places.map(x=>x.id===id?{...x,status:'visited',date:today()}:x)))openDetail(id)};actions.append(visited)}d.append(actions);if(!$('detail').open)$('detail').showModal()}
for(const [key,c] of Object.entries(C)){const o=el('option','',c[0]+' '+c[1]);o.value=key;$('category').append(o)}
$('photo-input').onchange=async e=>{const file=e.target.files[0];if(!file)return;const gen=++photoGeneration;photoBusy=true;$('save').disabled=true;$('form-error').textContent='';try{if(file.size>25000000)throw Error('A fotó túl nagy (max. 25 MB).');const bitmap=await createImageBitmap(file);try{const scale=Math.min(1,1000/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);const data=canvas.toDataURL('image/jpeg',.72);if(!safePhoto(data))throw Error('Nem sikerült tömöríteni a fotót.');if(gen===photoGeneration){photo=data;renderPhoto()}}finally{bitmap.close()}}catch(err){if(gen===photoGeneration)$('form-error').textContent=err.message||'A kép nem olvasható.'}finally{if(gen===photoGeneration){photoBusy=false;$('save').disabled=false;e.target.value=''}}};
$('remove-photo').onclick=()=>{photoGeneration++;photoBusy=false;$('save').disabled=false;photo='';renderPhoto()};
$('place-form').onsubmit=e=>{e.preventDefault();if(photoBusy)return;const p=readDraft();$('form-error').textContent='';if(!p.name.trim()||p.lat===''||p.lng===''){$('form-error').textContent='A név és a koordináták kötelezők.';return}try{const old=places.find(x=>x.id===editing);const next=clean({...p,lat:Number(p.lat),lng:Number(p.lng),id:editing||uid(),created:old?.created||Date.now(),demo:old?.demo||false});if(save(old?places.map(x=>x.id===editing?next:x):[...places,next])){$('editor').close();editing=null;notify('Élmény elmentve!')}else $('form-error').textContent=unreadable?'A korábbi mentés sérült. Állítsd vissza egy biztonsági mentésből.':'Nem sikerült menteni. A fotó eltávolítása felszabadíthat tárhelyet.'}catch(err){$('form-error').textContent=err.message}};
$('add').onclick=()=>openEditor();document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).close());$('pick').onclick=()=>{if(picking){const p=draft,id=editing;resetPick();drawDiscovery();if(p)openEditor(p,id)}else startPick()};$('editor-pick').onclick=()=>{if(!photoBusy)startPick(readDraft(),editing)};$('edit').onclick=()=>{const p=places.find(x=>x.id===selected);$('detail').close();if(p)openEditor(p,p.id)};
$('delete').onclick=()=>{const p=places.find(x=>x.id===selected);if(p&&confirm('Biztosan törlöd ezt a helyet: '+p.name+'?')&&save(places.filter(x=>x.id!==selected))){$('detail').close();notify('Hely törölve.')}};
$('show-map').onclick=()=>{const p=places.find(x=>x.id===selected);$('detail').close();setView('map');if(map&&p)map.setView([p.lat,p.lng],14);else notify('A térkép nem elérhető.')};
function gps(inEditor){if(!navigator.geolocation){notify('A helymeghatározás nem támogatott.');return}const data=inEditor?readDraft():draft||{},id=inEditor?editing:picking?editing:null;const button=$(inEditor?'editor-gps':'gps');button.disabled=true;navigator.geolocation.getCurrentPosition(pos=>{button.disabled=false;const {latitude,longitude}=pos.coords;if(map)map.setView([latitude,longitude],14);resetPick();drawDiscovery();if(inEditor&&$('editor').open){$('place-form').elements.lat.value=latitude.toFixed(6);$('place-form').elements.lng.value=longitude.toFixed(6)}else if(!inEditor)openEditor({...data,lat:latitude.toFixed(6),lng:longitude.toFixed(6)},id)},()=>{button.disabled=false;notify('A GPS nem elérhető vagy nincs engedélyezve.')},{timeout:12000,enableHighAccuracy:true})}
$('gps').onclick=()=>gps(false);$('editor-gps').onclick=()=>gps(true);$('map-layer').onclick=()=>{street=!street;setTiles()};$('fit').onclick=()=>{if(!map)return;const p=filtered();if(p.length)map.fitBounds(p.map(x=>[x.lat,x.lng]),{padding:[35,35],maxZoom:13});else map.setView([47.16,19.5],7)};
$('all-places').onclick=()=>setView('experiences');$('all-goals').onclick=()=>setView('wishlist');$('search').oninput=e=>{query=e.target.value.trim().toLocaleLowerCase('hu');render()};
$('export').onclick=()=>{
    if (unreadable && originalBackup === null) {
        notify('A tárhely nem érhető el, a mentés nem exportálható.');
        return;
    }
    const backup = originalBackup ?? JSON.stringify({version:1,places},null,2);
    const url=URL.createObjectURL(new Blob([backup],{type:'application/json'}));const a=el('a');a.href=url;a.download='FamilyQuest-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
$('import').onclick=()=>$('import-file').click();$('import-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>15000000)throw Error('Túl nagy mentés.');const next=parseBackup(await file.text());if(confirm('A visszaállítás lecseréli az összes jelenlegi helyet. Folytatod?')&&save(next,true))notify('Mentés visszaállítva.')}catch(err){notify('Érvénytelen mentési fájl: '+err.message)}finally{e.target.value=''}};
const DEMO=[['Nyíregyházi Állatpark','Nyíregyháza','zoo',48.009,21.725,'visited',5],['Tropicarium','Budapest','museum',47.407,19.015,'visited',5],['Visegrádi Fellegvár','Visegrád','nature',47.796,18.982,'visited',4],['Skanzen','Szentendre','museum',47.701,19.047,'planned',0]];
$('demo').onclick=()=>{if(places.some(p=>p.demo)){notify('A mintahelyek már szerepelnek.');return}const examples=DEMO.map(([name,city,category,lat,lng,status,rating])=>clean({name,city,category,lat,lng,status,rating,date:status==='visited'?today():'',notes:'Mintahely – nem valódi látogatás.',demo:true}));if(save([...places,...examples]))notify('Mintahelyek hozzáadva.')};$('clear-demo').onclick=()=>{if(save(places.filter(p=>!p.demo)))notify('Mintahelyek eltávolítva.')};
setTheme();initMap();render();if('serviceWorker'in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
/* FamilyQuest V0.3 – statikus helyfelfedező */
(function () {
    const types = {
        zoo: '🦁 Állatkertek',
        castle: '🏰 Várak, kastélyok',
        food: '🍔 Éttermek',
        park: '🎡 Élményparkok',
        play: '🛝 Játszóterek',
        water: '🏖️ Fürdők',
        museum: '🏛️ Múzeumok'
    };

    if (!map || !window.L) return;

    const panel = el('section', 'panel discovery');

    const heading = el('h2', '', '🧭 Helyek felfedezése');
    const select = el('select');
    select.setAttribute('aria-label', 'Helykategória');

    for (const [key, value] of Object.entries(types)) {
        const option = el('option', '', value);
        option.value = key;
        select.append(option);
    }

    const scope = el('select');
    scope.setAttribute('aria-label', 'Keresési terület');

    for (const [value, label] of [
        ['country', '🇭🇺 Magyarország'],
        ['local', 'Látható magyarországi térképterület']
    ]) {
        const option = el('option', '', label);
        option.value = value;
        scope.append(option);
    }

    const controls = el('div', 'button-row');

    const load = el('button', 'primary', 'Helyek betöltése');
    const clear = el('button', '', 'Találatok törlése');
    const info = el('p', 'muted', '');
    info.setAttribute('role', 'status');

    const source = el('a', 'muted',
        'Adatok: © OpenStreetMap közreműködők');
    source.href = 'https://www.openstreetmap.org/copyright';
    source.target = '_blank';
    source.rel = 'noopener noreferrer';

    controls.append(load, clear);
    panel.append(heading, select, scope, controls, info, source);
    $('map-panel').append(panel);

    const layer = L.layerGroup().addTo(map);
    const cache = new Map();

    const renderer = L.canvas({ padding: 0.2 });
    let results = null;
    let controller = null;
    let summary = '';

    function localRequired() {
        return ['food', 'play'].includes(select.value);
    }

    function hint() {
        if (localRequired()) {
            scope.value = 'local';
        } else if (scope.disabled) {
            scope.value = 'country';
        }
        scope.disabled = localRequired();

        info.textContent = scope.value === 'local'
            ? 'Nagyíts rá egy településre, majd töltsd be a helyeket.'
            : 'Keresés egész Magyarországon.';
    }

    select.onchange = clearResults;
    scope.onchange = clearResults;
    hint();

    function existing(p) {
        return places.find(x =>
            x.id === p.id ||
            (
                x.category === p.category &&
                x.name.toLowerCase() === p.name.toLowerCase() &&
                map.distance(
                    [x.lat, x.lng],
                    [p.lat, p.lng]
                ) < 100
            )
        );
    }

    function makePopup(p) {
        const popup = el('div');

        popup.append(
            el('strong', '', C[p.category][0] + ' ' + p.name),
            el('p', '', 'Még nem mentett hely')
        );

        if (p.city) popup.append(el('p', '', p.city));

        if (p.hours) {
            popup.append(el('p', '',
                'Nyitvatartás (OSM): ' + p.hours));
        }

        const link = el('a', '', 'OpenStreetMap adatlap');
        link.href = p.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        popup.append(link);

        for (const [status, label] of [
            ['planned', '🚩 Bakancslistára'],
            ['visited', '✓ Meglátogattuk']
        ]) {
            const button = el('button', 'discovery-save', label);

            button.onclick = () => {
                map.closePopup();

                const saved = existing(p);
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

        return popup;
    }

    drawDiscovery = function () {
        layer.clearLayers();
        if (!results) return;
        let count = 0;
        if (['home', 'map'].includes(view) && !favoriteOnly && !picking) {
            for (const p of results) {
                if (category !== 'all' && category !== p.category) continue;
                if (query && ![p.name, p.city].some(
                    s => s.toLocaleLowerCase('hu').includes(query)
                )) continue;
                if (existing(p)) continue;

                L.circleMarker([p.lat, p.lng], {
                    renderer,
                    radius: 8,
                    color: '#ffffff',
                    weight: 1.5,
                    fillColor: '#87999c',
                    fillOpacity: 0.9,
                    bubblingMouseEvents: false
                }).bindPopup(() => makePopup(p), { maxHeight: 230, maxWidth: 215 }).addTo(layer);
                count++;
            }
        }
        info.textContent = summary + ' · ' + count + ' látható, még nem mentett hely.';
    };

    function clearResults() {
        controller?.abort();
        controller = null;
        results = null;
        layer.clearLayers();
        load.disabled = false;
        hint();
    }
    clear.onclick = clearResults;
    cancelDiscoveryLoad = () => {
        if (controller) clearResults();
    };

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
                city: String(t['addr:city'] || ''),
                hours: String(t.opening_hours || ''),
                url: 'https://www.openstreetmap.org/' + o.type + '/' + o.id
            });
        }
        if (!items.size) throw new Error('Nincs érvényes helyadat');
        return [...items.values()];
    }

    async function getCategory(key, signal) {
        // Ugyanazt az országos fájlt használjuk minden térképkivágáshoz.
        const cached = cache.get(key);
        if (cached && Date.now() - cached.time < 3600000) return cached.items;

        const response = await fetch('./data/' + key + '.json', { signal });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const data = await response.json();
        if (signal.aborted) throw signal.reason;
        const items = parsePlaces(data, key);
        cache.set(key, { time: Date.now(), items });
        return items;
    }

    load.onclick = async () => {
        const key = select.value;
        const bounds = scope.value === 'local' ? map.getBounds() : null;
        if (bounds && map.getZoom() < 12) {
            notify('Nagyíts rá a keresett településre!');
            return;
        }
        if (bounds && !bounds.intersects([[45.7, 16], [48.7, 23]])) {
            notify('A keresett terület Magyarországon kívül van.');
            return;
        }

        clearResults();
        if (category !== 'all' || favoriteOnly || query) {
            category = 'all';
            favoriteOnly = false;
            query = '';
            $('search').value = '';
            render();
        }
        const current = new AbortController();
        controller = current;
        const timeout = setTimeout(() => current.abort(), 30000);
        load.disabled = true;
        info.textContent = 'Helyek betöltése…';

        try {
            const items = await getCategory(key, current.signal);
            if (controller !== current) return;
            results = bounds ? items.filter(p => bounds.contains(p)) : items;
            summary = types[key] + ': ' + results.length + ' találat';
            if (!bounds && ['home', 'map'].includes(view)) {
                map.fitBounds(results.map(p => [p.lat, p.lng]), {
                    padding: [25, 25], maxZoom: 12
                });
            }
            drawDiscovery();
        } catch (error) {
            if (controller !== current) return;
            const reason = current.signal.aborted ? 'Időtúllépés'
                : error instanceof SyntaxError ? 'Hibás adatfájl' : error.message;
            info.textContent = 'A betöltés sikertelen. ' + reason + '. Próbáld újra később.';
        } finally {
            clearTimeout(timeout);
            if (controller === current) {
                load.disabled = false;
                controller = null;
            }
        }
    };
})();
