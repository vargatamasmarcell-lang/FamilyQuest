'use strict';

// Három változat összevetése azonosítónként. A távoli törlés csak akkor
// érvényesül, ha a másik eszköz közben nem szerkesztette ugyanazt a helyet.
function mergeJournals(base, local, remote) {
    const index = rows => new Map(rows.map(p => [p.id, p]));
    const before = index(base), here = index(local), there = index(remote);
    const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
    const items = [];
    let conflicts = 0;
    for (const id of new Set([...there.keys(), ...here.keys()])) {
        const old = before.get(id), a = here.get(id), b = there.get(id);
        if (same(a,b) || same(old,b)) {
            if (a) items.push(a);
        } else if (same(old,a)) {
            if (b) items.push(b);
        } else {
            conflicts++;
            if (b) items.push(b);
            if (a) items.push(b ? {...a,id:uid(),name:a.name+' (másolat)'} : a);
        }
    }
    return {items, conflicts};
}

// Az IndexedDB nem fogyasztja el a vendégfotóknak fenntartott localStorage-ot.
// A helyi állapot és az utolsó közös változat egy tranzakcióban frissül.
function openJournalStore() {
    return new Promise((resolve,reject) => {
        const request = indexedDB.open('familyquest.journals',1);
        request.onupgradeneeded = () => request.result.createObjectStore('accounts');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
    });
}

function startJournalSync(client, project, publicKey) {
    const panel = $('sync-panel');
    const real = rows => rows.filter(p => !p.demo);
    const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
    const active = () => Boolean(state?.enabled);
    const dirty = () => active() && !equal(real(state.items),state.base);
    let database, account, state, guest, timer, request, working = false, writing = false;

    function display(text, type = '') {
        const enabled = active();
        panel.dataset.state = type;
        $('sync-status').textContent = text;
        show('sync-start', !enabled);
        show('sync-running',enabled);
        $('sync-enable').disabled = $('sync-stop').disabled = writing || !state;
        $('sync-now').disabled = working || writing;
        $('sync-time').textContent = state?.last ?
            'Utolsó sikeres szinkronizálás · ' + new Date(state.last).toLocaleString('hu-HU') : '';
        $('save-mode').textContent = enabled ? 'Fiókos napló' : 'Helyi mentés';
        $('save-status').textContent = enabled ? text : 'Helyi mentés';
        $('account-sync').textContent = enabled ? text + ' →' : 'Felhőmentés beállítása →';
        if (!enabled) {
            const count = real(places).length;
            show('sync-copy-label',count > 0 && !unreadable);
            $('sync-count').textContent = '(' + count + ')';
        }
    }

    function swap(items) {
        for (const id of ['editor','detail','county-detail']) $(id).close();
        photoGeneration++;
        photo = '';
        selected = null;
        $('place-form').reset();
        renderPhoto();
        $('detail-content').replaceChildren();
        $('county-local').replaceChildren();
        places = items;
        setView(view === 'settings' ? 'settings' : 'home');
    }

    function leave() {
        clearTimeout(timer);
        request?.abort();
        request = null;
        working = writing = false;
        state = null;
        $('sync-copy').checked = false;
        if (guest) {
            unreadable = guest.unreadable;
            originalBackup = guest.originalBackup;
            swap(guest.items);
            guest = null;
        }
    }

    function enter() {
        guest = {items:places, unreadable, originalBackup};
        unreadable = false;
        originalBackup = null;
        swap(state.items);
    }

    function read(key) {
        return new Promise((resolve,reject) => {
            const req = database.transaction('accounts').objectStore('accounts').get(key);
            req.onsuccess = () => resolve(req.result || {
                enabled:false, seq:0, revision:0, base:[], items:[], last:0
            });
            req.onerror = () => reject(req.error);
        });
    }

    async function commit(change) {
        const current = account, previous = state;
        if (writing || !current || !previous) throw Error('busy');
        writing = true;
        const next = {...previous,...change,seq:previous.seq+1};
        try {
            await new Promise((resolve,reject) => {
                const tx = database.transaction('accounts','readwrite');
                const store = tx.objectStore('accounts');
                const req = store.get(current.key);
                let stale = false;
                req.onsuccess = () => {
                    // Két megnyitott lap közül a régi ne írhassa felül az újabbat.
                    stale = (req.result?.seq ?? 0) !== previous.seq;
                    if (stale || current !== account) tx.abort();
                    else store.put(next,current.key);
                };
                tx.oncomplete = () => resolve();
                tx.onabort = () => reject(Error(stale ? 'stale' : 'storage'));
            });
            if (current !== account) throw Error('cancelled');
            state = next;
        } finally {
            if (current === account) writing = false;
        }
    }

    function failed(error) {
        if (error.message === 'stale') {
            display('Másik lapon változott a napló. Frissítsd az oldalt.', 'error');
        } else if (error.message === 'storage' || error.name === 'QuotaExceededError') {
            display('Nem sikerült a helyi mentés. Ellenőrizd a tárhelyet.', 'error');
        } else if (error.message === 'limit') {
            display('A napló túl nagy. Készíts JSON-mentést, majd csökkentsd a fotók számát.', 'error');
        } else if (!navigator.onLine) {
            display(dirty() ? 'Offline · küldésre vár' : 'Offline · helyi másolat');
        } else {
            display('A szinkronizálás nem sikerült. Próbáld újra.', 'error');
        }
    }

    function schedule(delay = 500) {
        clearTimeout(timer);
        if (active()) timer = setTimeout(sync,delay);
    }

    async function exchange(current, revision, changes) {
        const {data,error} = await client.getSession();
        if (current !== account || !active() || error || data.session?.user.id !== current.id)
            throw Error('session');
        const body = JSON.stringify({p_owner:current.id,p_revision:revision,p_places:changes});
        if (new Blob([body]).size > 11534336) throw Error('limit');
        const controller = new AbortController();
        request = controller;
        const timeout = setTimeout(() => controller.abort(),30000);
        try {
            const response = await fetch('https://' + project + '.supabase.co/rest/v1/rpc/familyquest_sync',{
                method:'POST', cache:'no-store', signal:controller.signal, body,
                headers:{apikey:publicKey, Authorization:'Bearer '+data.session.access_token,
                    'Content-Type':'application/json'}
            });
            if (!response.ok) throw Error(response.status === 413 ? 'limit' : 'server');
            const result = await response.json();
            if (!Number.isSafeInteger(result.revision) || result.revision < revision)
                throw Error('revision');
            return result;
        } finally {
            clearTimeout(timeout);
            if (request === controller) request = null;
        }
    }

    function editingNow() {
        return picking || $('editor').open || $('detail').open || $('county-detail').open;
    }

    async function sync() {
        if (!active() || working) return;
        if (writing || editingNow()) return schedule(2000);
        if (!navigator.onLine) return failed(Error('offline'));
        const current = account;
        const initial = state;
        working = true;
        display('Szinkronizálás…');
        let delay = 60000;
        try {
            // Egy másik lap időközben már újabb állapotot menthetett.
            const cached = await read(current.key);
            if (current !== account || !active() || state !== initial || writing) return;
            if (cached.seq !== initial.seq) {
                if (editingNow()) { delay = 2000; return; }
                if (!cached.enabled) {
                    leave();
                    state = cached;
                    display('Ezen az eszközön kikapcsolva');
                    return;
                }
                state = cached;
                places = cached.items;
                render();
                delay = 400;
                return;
            }
            const upload = dirty() ? real(initial.items) : undefined;
            const result = await exchange(current,initial.revision,upload);
            if (current !== account || !active()) return;
            if (writing || (editingNow() && !result.saved)) { delay = 2000; return; }
            let conflicts = 0;
            if (result.saved && upload && result.revision === initial.revision+1) {
                // A feltöltés közben keletkezett új szerkesztés a következő körre marad.
                await commit({revision:result.revision,base:upload,last:Date.now()});
            } else if (result.revision !== initial.revision) {
                if (!Array.isArray(result.places)) throw Error('invalid');
                const remote = parseBackup(JSON.stringify(result.places));
                if (remote.some((p,i) => p.demo || p.id !== result.places[i].id ||
                    p.photo !== result.places[i].photo)) throw Error('invalid');
                const merged = mergeJournals(initial.base,real(state.items),remote);
                conflicts = merged.conflicts;
                const items = [...merged.items,...state.items.filter(p => p.demo)];
                await commit({revision:result.revision,base:remote,items});
                places = items;
                render();
            } else if (upload) {
                throw Error('invalid');
            }
            if (conflicts) notify('Párhuzamos módosítás történt. A szerkesztett változatokat megtartottuk.');
            if (dirty()) {
                delay = 400;
                display('Küldésre vár');
            } else {
                display('Szinkronizálva');
                $('sync-time').textContent = 'Utolsó ellenőrzés · ' + new Date().toLocaleString('hu-HU');
            }
        } catch (error) {
            if (current === account && active()) failed(error);
        } finally {
            if (current === account) {
                working = false;
                $('sync-now').disabled = false;
                schedule(dirty() && panel.dataset.state !== 'error' ? Math.min(delay,2000) : delay);
            }
        }
    }

    async function switchUser(id) {
        leave();
        const current = account = id ? {id,key:project + ':' + id} : null;
        show('sync-panel',Boolean(id));
        display('Helyi napló');
        if (!current) return;
        try {
            database ||= await openJournalStore();
            const cached = await read(current.key);
            if (current !== account) return;
            state = cached;
            if (state.enabled) {
                enter();
                display('Kapcsolódás…');
                schedule(0);
            } else display('Ezen az eszközön kikapcsolva');
        } catch {
            if (current === account) display('A böngésző tárhelye nem érhető el.','error');
        }
    }

    $('sync-enable').onclick = async () => {
        if (active() || !state || writing) return;
        const current = account;
        const copy = $('sync-copy').checked && !unreadable;
        const items = copy ? mergeJournals([],real(places),state.items).items : state.items;
        try {
            await commit({enabled:true,items});
            enter();
            $('sync-copy').checked = false;
            display('Kapcsolódás…');
            schedule(0);
        } catch (e) { if (account === current) failed(e); }
    };

    $('sync-stop').onclick = async () => {
        if (!active() || writing) return;
        if (!confirm('A fiók naplója és a függő változások megmaradnak. A vendégnaplóhoz térsz vissza. Folytatod?')) return;
        const current = account;
        try {
            request?.abort();
            await commit({enabled:false});
            const cached = state;
            leave();
            state = cached;
            display('Ezen az eszközön kikapcsolva');
        } catch (e) { if (current === account) failed(e); }
    };
    $('sync-now').onclick = sync;
    window.addEventListener('online',() => schedule(0));
    window.addEventListener('offline',() => { if (active()) failed(Error('offline')); });
    document.addEventListener('visibilitychange',() => {
        if (document.visibilityState === 'visible') schedule(0);
    });

    return {switchUser, active, async save(items) {
        const current = account;
        try {
            await commit({items});
            places = items;
            render();
            display(navigator.onLine ? 'Helyben mentve · küldésre vár' : 'Offline · küldésre vár');
            schedule();
            return true;
        } catch (e) {
            if (account === current) failed(e);
            notify('Nem sikerült menteni. Ellenőrizd a szinkronizálás állapotát.');
            return false;
        }
    }, refreshGuest() {
        if (account && !active()) display('Ezen az eszközön kikapcsolva');
    }};
}
