'use strict';
const $=id=>document.getElementById(id);
const C={zoo:['🐾','Állatkert / vadaspark','#36a85b'],food:['🍴','Étterem','#e88b36'],museum:['🏛️','Kiállítás / múzeum','#9d70e8'],nature:['🌲','Kirándulás','#2691d4'],play:['🛝','Játszótér','#eab42a'],park:['🎡','Élménypark','#e76cab'],water:['🏖️','Fürdő / strand','#2eb9b6'],hotel:['🏨','Szállás','#7e90e7'],sport:['🏎️','Sport / motorsport','#ee6667'],other:['📍','Egyéb','#8e9da5']};
C.castle = ['🏰', 'Vár / kastély', '#bd9863'];
const NAV=[['home','⌂','Főoldal'],['map','🗺','Térkép'],['experiences','▤','Élmények'],['wishlist','⚑','Bakancslista'],['stats','▥','Statisztika'],['settings','⚙','Beállítás']];
const KEY='familyquest.places.v1';let places=[],view='home',query='',favoriteOnly=false,editing=null,selected=null,picking=false,draft=null,photo='',photoBusy=false,photoGeneration=0,map=null,markers=null,toastTimer;
let drawDiscovery = () => {};
let renderCounties = () => {};
let showCountyForPlace = () => {};
const categories = new Set();
const inCategory = key => !categories.size || categories.has(key);
const normalize = value => value.toLocaleLowerCase('hu').normalize('NFD')
    .replace(/\p{M}/gu, '').replace(/\s+/g,' ').trim();
function matches(text) {
    return !query || query.split(' ').every(word => text.includes(word));
}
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
let cloudJournal;
let accountDisplayName = '';
function homeTitle() { return 'Üdv újra, ' + (accountDisplayName || 'Család') + '! 👋'; }
async function save(next, restoring=false) {
    if (cloudJournal?.active()) return cloudJournal.save(next);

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
    cloudJournal?.refreshGuest();
    render();
    return true;
}
function themeMode(){return document.documentElement.dataset.theme}
try{if(localStorage.getItem('familyquest.theme')==='light')document.documentElement.dataset.theme='light'}catch(e){}
function setTheme(){ $('theme').textContent=themeMode()==='light'?'☾':'☀';document.querySelector('meta[name=theme-color]').content=themeMode()==='light'?'#f4f7f2':'#101715' }
$('theme').onclick=()=>{document.documentElement.dataset.theme=themeMode()==='dark'?'light':'dark';try{localStorage.setItem('familyquest.theme',themeMode())}catch(e){}setTheme()};
function initMap() {
    if (!window.L) {
        $('map').textContent = 'A térkép most nem elérhető. A helyek koordinátákkal továbbra is menthetők.';
        return;
    }
    const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    map = L.map('map', {
        worldCopyJump:true, zoomControl:false, minZoom:2, maxZoom:19,
        zoomAnimation:animate, fadeAnimation:animate, markerZoomAnimation:animate
    });
    map.fitBounds([[45.72,16.08],[48.59,22.91]], {padding:[10,10],maxZoom:7,animate:false});
    setupMapControls(map);
    markers = L.layerGroup().addTo(map);
    map.on('click', e => {
        if (!picking) return;
        const data = draft || {}, id = editing;
        resetPick();
        drawDiscovery();
        openEditor({...data,lat:e.latlng.lat.toFixed(6),lng:e.latlng.lng.toFixed(6)}, id);
    });
}
function resetPick() {
    picking = false;
    draft = null;
    if (map) { map.getContainer().style.cursor = ''; map.fire('pickingchange'); }
    $('map-note').textContent = 'A szaggatott keretű jelölők a tervezett helyek.';
    $('pick').replaceChildren(mapIcon('pin'),'Hely kijelölése');
}
function filtered(){return places.filter(p=>inCategory(p.category)&&matches(normalize([p.name,p.city,p.notes].join(' ')))&&(!favoriteOnly||p.favorite)&&(view!=='wishlist'||p.status==='planned')&&(view!=='experiences'||p.status==='visited'))}
function sorted(a){return [...a].sort((a,b)=>(b.date||'').localeCompare(a.date||'')||b.created-a.created)}
function placeButton(p){const cat=C[p.category],b=el('button','place');b.type='button';b.onclick=()=>openDetail(p.id);if(p.photo){const img=el('img','symbol');img.src=p.photo;img.alt='';img.loading='lazy';b.append(img)}else b.append(categoryIcon(p.category,'symbol'));const info=el('span');info.append(el('strong','',p.name+(p.favorite?' ♥':'')),el('span','sub',[p.city,cat[1],p.status==='planned'?'Bakancslista':p.date,p.demo?'Minta':null].filter(Boolean).join(' · ')));if(p.notes)info.append(el('span','notes',p.notes));b.append(info,el('span','rating',p.rating?'★ '+p.rating:''));return b}
function renderList(target,items,empty,cta=false){const root=$(target);root.replaceChildren();if(!items.length){const div=el('div','empty',empty);if(cta){const b=el('button','','＋ Új hely');b.onclick=()=>openEditor(view==='wishlist'?{status:'planned',date:''}:{});div.append(b)}root.append(div)}else items.forEach(p=>root.append(placeButton(p)))}
function renderNav() {
    const icons = $('nav-icons')?.content;
    for (const root of [$('desktop-nav'), $('mobile-nav')]) {
        root.replaceChildren();
        for (const [id, icon, label] of NAV) {
            const b = el('button', 'nav' + (view === id ? ' active' : ''));
            const symbol = el('span', 'nav-icon');
            symbol.setAttribute('aria-hidden', 'true');
            symbol.append(icons?.querySelector(`[data-page="${id}"]`)?.cloneNode(true) ?? icon);
            b.append(symbol, el('span', '', label));
            if (view === id) b.setAttribute('aria-current', 'page');
            b.onclick = () => {
                setView(id);
                if (id === 'map' && map) {
                    map.invalidateSize();
                    map.fitBounds([[45.72,16.08],[48.59,22.91]], {padding:[10,10], animate:false});
                    if (window.innerWidth <= 700) $('filters').scrollIntoView({block:'start'});
                }
            };
            root.append(b);
        }
    }
}
function setView(v, opts = {}) {
    view = v;
    categories.clear();
    query = '';
    favoriteOnly = !!opts.favorite;
    $('search').value = '';
    $('scope').value = opts.saved ? 'saved' : 'country';
    resetPick();
    editing = null;
    render();
    window.scrollTo({top: 0, behavior: 'auto'});
}
function render(){const visited=places.filter(p=>p.status==='visited'),planned=places.filter(p=>p.status==='planned'),cities=new Set(visited.map(p=>p.city.toLocaleLowerCase('hu')).filter(Boolean));renderNav();const titles={home:[homeTitle(),'Minden közös kaland egy helyen.'],map:['Élménytérkép','Fedezd fel a már meglátogatott és tervezett helyeket.'],experiences:['Élményeink','A közös kalandok naplója.'],wishlist:['Bakancslista','A következő családi kalandok.'],stats:['Statisztikák','Így fedezitek fel a világot.'],settings:['Beállítások','Fiók, mentés és szinkronizálás.']}[view];$('page-title').textContent=titles[0];$('page-subtitle').textContent=titles[1];
$('overview').classList.toggle('home-overview', view === 'home');
$('metrics').replaceChildren();
for (const [key,icon,num,label,action] of [
    ['pin','📍',visited.length,view === 'home' ? 'Látogatás' : 'Meglátogatott hely',()=>setView('experiences')],
    ['city','🏙️',cities.size,'Település',()=>setView('stats')],
    ['flag','🚩',planned.length,'Bakancslista',()=>setView('wishlist')],
    ['favorites','♥',places.filter(p=>p.favorite).length,'Kedvenc',()=>setView('home',{favorite:true})]
]) {
    const card = el('button','metric');
    const info = el('span');
    const symbol = el('span','emoji');
    card.dataset.metric = key;
    card.onclick = action;
    symbol.setAttribute('aria-hidden','true');
    symbol.append(view === 'home' ? mapIcon(key) : icon);
    info.append(el('strong','',num),el('span','muted',label));
    card.append(symbol,info);
    $('metrics').append(card);
}
renderFilters();
show('dashboard',['home','map','experiences','wishlist'].includes(view));show('map-panel',view==='home'||view==='map');show('list-panel',view!=='map');show('lower',view==='home'||view==='stats');show('goals-panel',view==='home');show('settings',view==='settings');show('metrics',view!=='settings');show('filters',['home','map','experiences','wishlist'].includes(view));show('all-places',view==='home');show('search',['home','map','experiences','wishlist'].includes(view));$('dashboard').classList.toggle('single',view!=='home');$('lower').classList.toggle('single',view==='stats');
const items=filtered();$('list-title').textContent=view==='wishlist'?'Tervezett helyek':view==='experiences'?'Meglátogatott helyek':favoriteOnly?'Kedvenc helyek':'Legutóbbi élmények';renderList('places',view==='home'&&!favoriteOnly?sorted(items.filter(p=>p.status==='visited')).slice(0,5):sorted(items),'Nincs megjeleníthető hely. Adj hozzá egy új élményt!',true);renderList('goals',sorted(items.filter(p=>p.status==='planned')).slice(0,4),'Még nincs célpont a bakancslistán.');
$('bars').replaceChildren();for(const [key,c] of Object.entries(C)){const n=visited.filter(p=>p.category===key).length;if(!n)continue;const row=el('div','barrow'),track=el('div','track'),bar=el('div','bar');bar.style.width=(100*n/visited.length)+'%';bar.style.background=c[2];track.append(bar);row.append(categoryLabel(key,c[1]),track,el('span','',n));$('bars').append(row)}if(!visited.length)$('bars').append(el('p','muted','Az első látogatás után megjelennek a statisztikák.'));
$('achievements').replaceChildren();for(const [label,unlocked] of [['🧭 Első kaland',visited.length>=1],['🐾 Állatbarát',visited.filter(p=>p.category==='zoo').length>=3],['🍴 Ínyenc',visited.filter(p=>p.category==='food').length>=5],['🏆 Felfedező',cities.size>=10]])$('achievements').append(el('span','achievement'+(unlocked?'':' locked'),label+(unlocked?' ✓':' 🔒')));
show('progress',view==='stats');
show('plan-open', ['home','map','wishlist'].includes(view) && !picking);
show('adventure-open', (view === 'home' || view === 'map') && !picking);
show('search-box',['home','map','experiences','wishlist'].includes(view));
if (map && ['home','map'].includes(view)) requestAnimationFrame(() => map.invalidateSize());
drawDiscovery();
renderCounties();
}

function renderFilters() {
    const root = $('filters');
    if (!root.childElementCount) {
        for (const [key,label] of [['favorites','Kedvencek'], ['all','Összes'],
            ...Object.entries(C).map(([k,c]) => [k,c[1]])]) {
            const button = el('button','chip');
            button.append(categoryIcon(key), label);
            button.dataset.key = key;
            button.onclick = () => {
                if (key === 'favorites') favoriteOnly = !favoriteOnly;
                else if (key === 'all') categories.clear();
                else if (!categories.delete(key)) categories.add(key);
                render();
            };
            root.append(button);
        }
    }
    root.classList.toggle('expanded',view==='map');
    for (const b of root.children) {
        const key = b.dataset.key;
        const active = key==='favorites' ? favoriteOnly :
            key==='all' ? categories.size===0 : categories.has(key);
        b.classList.toggle('active',active);
        b.setAttribute('aria-pressed',String(active));
    }
}
function renderPhoto(){show('photo-preview',!!photo);if(photo)$('preview-img').src=photo;else $('preview-img').removeAttribute('src')}
function openEditor(p={},id=null){editing=id;const f=$('place-form');f.reset();photoGeneration++;photoBusy=false;$('save').disabled=false;$('form-error').textContent='';$('editor-title').textContent=id?'Hely szerkesztése':'Új hely hozzáadása';const values={name:'',city:'',category:'other',status:view==='wishlist'?'planned':'visited',date:view==='wishlist'?'':today(),rating:0,lat:'',lng:'',notes:'',favorite:false,...p};for(const [k,v] of Object.entries(values)){const input=f.elements.namedItem(k);if(input){if(input.type==='checkbox')input.checked=Boolean(v);else input.value=v}}photo=safePhoto(p.photo);renderPhoto();if(!$('editor').open)$('editor').showModal()}
function readDraft(){const f=$('place-form');return {...Object.fromEntries(new FormData(f)),favorite:f.elements.favorite.checked,photo}}
function startPick(data=null,id=null){if(!map){notify('A térkép nem elérhető. Add meg a koordinátákat.');return}if($('editor').open)$('editor').close();setView('map',{saved:true});draft=data;editing=id;picking=true;map.fire('pickingchange');drawDiscovery();map.getContainer().style.cursor='crosshair';$('map-note').textContent='Kattints vagy koppints a kívánt helyre!';$('pick').replaceChildren(mapIcon('close'),'Kijelölés megszakítása');notify('Válassz helyet a térképen.')}
function openDetail(id){const p=places.find(x=>x.id===id);if(!p)return;selected=id;$('detail-title').replaceChildren(categoryIcon(p.category),' '+p.name);const d=$('detail-content');d.replaceChildren();if(p.photo){const img=el('img','detail-image');img.src=p.photo;img.alt=p.name+' – saját fotó';d.append(img)}for(const [label,value] of [['Település',p.city],['Kategória',C[p.category][1]],['Állapot',p.status==='visited'?'Meglátogattuk':'Bakancslista'],['Dátum',p.date],['Értékelés',p.rating?'★'.repeat(p.rating):'Nincs'],['Kedvenc',p.favorite?'Igen':'Nem'],['Koordináták',p.lat.toFixed(5)+', '+p.lng.toFixed(5)],['Megjegyzés',p.notes],['Adat',p.demo?'Mintahely':'']]){if(!value)continue;const row=el('div','detail-row');row.append(el('div','muted',label),el('div','detail-notes',value));d.append(row)}showCountyForPlace(d,p);d.append(facilities.button(p));const actions=el('div','button-row');const fav=el('button','',p.favorite?'♥ Kedvenc eltávolítása':'♡ Kedvencnek jelölés');fav.onclick=async()=>{if(await save(places.map(x=>x.id===id?{...x,favorite:!x.favorite}:x)))openDetail(id)};actions.append(fav);if(p.status==='planned'){const visited=el('button','primary','✓ Meglátogattuk');visited.onclick=async()=>{if(await save(places.map(x=>x.id===id?{...x,status:'visited',date:today()}:x)))openDetail(id)};actions.append(visited)}d.append(actions,directionsFor(p),destinationTools(p));if(!$('detail').open)$('detail').showModal()}
for(const [key,c] of Object.entries(C)){const o=el('option','',c[0]+' '+c[1]);o.value=key;$('category').append(o)}
$('photo-input').onchange=async e=>{const file=e.target.files[0];if(!file)return;const gen=++photoGeneration;photoBusy=true;$('save').disabled=true;$('form-error').textContent='';try{if(file.size>25000000)throw Error('A fotó túl nagy (max. 25 MB).');const bitmap=await createImageBitmap(file);try{const scale=Math.min(1,1000/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);const data=canvas.toDataURL('image/jpeg',.72);if(!safePhoto(data))throw Error('Nem sikerült tömöríteni a fotót.');if(gen===photoGeneration){photo=data;renderPhoto()}}finally{bitmap.close()}}catch(err){if(gen===photoGeneration)$('form-error').textContent=err.message||'A kép nem olvasható.'}finally{if(gen===photoGeneration){photoBusy=false;$('save').disabled=false;e.target.value=''}}};
$('remove-photo').onclick=()=>{photoGeneration++;photoBusy=false;$('save').disabled=false;photo='';renderPhoto()};
$('place-form').onsubmit=async e=>{e.preventDefault();if(photoBusy)return;const p=readDraft();$('form-error').textContent='';if(!p.name.trim()||p.lat===''||p.lng===''){$('form-error').textContent='A név és a koordináták kötelezők.';return}try{const old=places.find(x=>x.id===editing);const next=clean({...p,lat:Number(p.lat),lng:Number(p.lng),id:editing||uid(),created:old?.created||Date.now(),demo:old?.demo||false});if(await save(old?places.map(x=>x.id===editing?next:x):[...places,next])){$('editor').close();editing=null;notify('Élmény elmentve!')}else $('form-error').textContent=unreadable?'A korábbi mentés sérült. Állítsd vissza egy biztonsági mentésből.':'Nem sikerült menteni. A fotó eltávolítása felszabadíthat tárhelyet.'}catch(err){$('form-error').textContent=err.message}};
$('add').onclick=()=>openEditor();document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).close());$('pick').onclick=()=>{if(picking){const p=draft,id=editing;resetPick();drawDiscovery();if(p)openEditor(p,id)}else startPick()};$('editor-pick').onclick=()=>{if(!photoBusy)startPick(readDraft(),editing)};$('edit').onclick=()=>{const p=places.find(x=>x.id===selected);$('detail').close();if(p)openEditor(p,p.id)};
$('delete').onclick=async()=>{const p=places.find(x=>x.id===selected);if(p&&confirm('Biztosan törlöd ezt a helyet' + (cloudJournal?.active() ? ' a fiók minden eszközéről' : '') + '? ' + p.name)&&await save(places.filter(x=>x.id!==selected))){$('detail').close();notify('Hely törölve.')}};
$('show-map').onclick=()=>{const p=places.find(x=>x.id===selected);$('detail').close();setView('map',{saved:true});if(map&&p)map.setView([p.lat,p.lng],14);else notify('A térkép nem elérhető.')};
function gps(inEditor){if(!navigator.geolocation){notify('A helymeghatározás nem támogatott.');return}const data=inEditor?readDraft():draft||{},id=inEditor?editing:picking?editing:null;const button=$(inEditor?'editor-gps':'gps');button.disabled=true;navigator.geolocation.getCurrentPosition(pos=>{button.disabled=false;const {latitude,longitude}=pos.coords;if(map)map.setView([latitude,longitude],14);resetPick();drawDiscovery();if(inEditor&&$('editor').open){$('place-form').elements.lat.value=latitude.toFixed(6);$('place-form').elements.lng.value=longitude.toFixed(6)}else if(!inEditor)openEditor({...data,lat:latitude.toFixed(6),lng:longitude.toFixed(6)},id)},()=>{button.disabled=false;notify('A GPS nem elérhető vagy nincs engedélyezve.')},{timeout:12000,enableHighAccuracy:true})}
$('gps').onclick=()=>gps(false);$('editor-gps').onclick=()=>gps(true);
$('all-places').onclick=()=>setView('experiences');$('all-goals').onclick=()=>setView('wishlist');$('search').oninput=e=>{query=normalize(e.target.value);render()};
$('export').onclick=()=>{
    if (unreadable && originalBackup === null) {
        notify('A tárhely nem érhető el, a mentés nem exportálható.');
        return;
    }
    const backup = originalBackup ?? JSON.stringify({version:1,places},null,2);
    const url=URL.createObjectURL(new Blob([backup],{type:'application/json'}));const a=el('a');a.href=url;a.download='FamilyQuest-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
$('import').onclick=()=>$('import-file').click();$('import-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>15000000)throw Error('Túl nagy mentés.');const current=places;const next=parseBackup(await file.text());
if(current!==places)throw Error('Közben megváltozott a napló. Válaszd ki újra a fájlt.');
const warning=cloudJournal?.active()?'A visszaállítás a fiók összes eszközén lecseréli a jelenlegi helyeket és fotókat. Folytatod?':'A visszaállítás lecseréli az összes jelenlegi helyet. Folytatod?';
if(confirm(warning)&&await save(next,true))notify('Mentés visszaállítva.')}catch(err){notify('Érvénytelen mentési fájl: '+err.message)}finally{e.target.value=''}};
const DEMO=[['Nyíregyházi Állatpark','Nyíregyháza','zoo',48.009,21.725,'visited',5],['Tropicarium','Budapest','museum',47.407,19.015,'visited',5],['Visegrádi Fellegvár','Visegrád','nature',47.796,18.982,'visited',4],['Skanzen','Szentendre','museum',47.701,19.047,'planned',0]];
$('demo').onclick=async()=>{if(places.some(p=>p.demo)){notify('A mintahelyek már szerepelnek.');return}const examples=DEMO.map(([name,city,category,lat,lng,status,rating])=>clean({name,city,category,lat,lng,status,rating,date:status==='visited'?today():'',notes:'Mintahely – nem valódi látogatás.',demo:true}));if(await save([...places,...examples]))notify('Mintahelyek hozzáadva.')};$('clear-demo').onclick=async()=>{if(await save(places.filter(p=>!p.demo)))notify('Mintahelyek eltávolítva.')};
setTheme();initMap();render();if('serviceWorker'in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
