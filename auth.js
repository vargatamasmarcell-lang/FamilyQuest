'use strict';

(() => {
    const dialog = $('account');
    const opener = $('account-open');
    const settings = $('account-settings');
    const form = $('account-form');
    const email = $('account-email');
    const password = $('account-password');
    const repeat = $('account-repeat');
    const message = $('account-message');
    const signupName = $('account-name');
    const signupFamily = $('account-family');
    const profileName = $('profile-name');
    const profileFamily = $('profile-family');
    const profileForm = $('profile-form');
    const actions = {
        login: 'Bejelentkezés', register: 'Profil létrehozása',
        forgot: 'Jelszó-visszaállító levél kérése', change: 'Új jelszó mentése'
    };
    let mode, user, busy = false;

    function open() {
        if (!dialog.open) dialog.showModal();
    }
    opener.onclick = settings.onclick = open;
    dialog.onclose = () => {
        form.reset();
        if (mode && !busy) render(user ? 'profile' : 'login');
    };

    const {projectRef, publishableKey} = window.familyQuestSupabase || {};
    if (!/^[a-z0-9]{20}$/.test(projectRef) ||
        !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey) ||
        !window.FamilyQuestAuth?.AuthClient || !window.crypto?.subtle) {
        opener.title = settings.textContent = $('account-title').textContent = 'Helyi mentés';
        opener.setAttribute('aria-label', opener.title);
        $('account-open-label').textContent = 'Fiók';
        $('account-state').textContent = 'A helyeket és fotókat csak ez a böngésző tárolja.';
        message.textContent = 'A bejelentkezés és a felhőmentés jelenleg nem érhető el.';
        dialog.querySelector('.account-note').textContent =
            'A helyeid és fotóid ebben a böngészőben maradnak. Másik eszközre a Beállítások menüben készített JSON-mentéssel viheted át őket.';
        return;
    }

    const redirectTo = new URL('./', location.href).href;
    const client = new FamilyQuestAuth.AuthClient({
        url: 'https://' + projectRef + '.supabase.co/auth/v1',
        headers: {apikey: publishableKey},
        storageKey: 'familyquest.auth.' + projectRef,
        flowType: 'pkce',
        detectSessionInUrl: false,
        persistSession: true,
        autoRefreshToken: true
    });

    cloudJournal = startJournalSync(client, projectRef, publishableKey);
    $('account-sync').onclick = () => {
        dialog.close();
        setView('settings');
        $('sync-panel').scrollIntoView({block:'center'});
    };

    function status(text, error = false) {
        message.textContent = text;
        message.classList.toggle('error', error);
    }

    function render(next, text = '') {
        mode = next;
        const creating = mode === 'register' || mode === 'change';
        const profile = mode === 'profile';
        const registering = mode === 'register';
        password.value = repeat.value = '';
        if (profile) {
            email.value = '';
            loadProfileFields();
        }
        for (const [field, required] of [[signupName, true], [signupFamily, false]]) {
            show(field.parentElement.id, registering);
            field.disabled = !registering;
            field.required = registering && required;
            if (!registering) field.value = '';
        }
        show('account-modes', mode === 'login' || mode === 'register');
        show('account-form', !profile);
        show('account-profile', profile);
        for (const id of ['login', 'register']) {
            $('account-' + id).setAttribute('aria-pressed', String(mode === id));
        }
        $('account-title').textContent = mode === 'change' ? 'Új jelszó' :
            mode === 'forgot' ? 'Elfelejtett jelszó' :
            mode === 'profile' ? 'Saját profil' : 'FamilyQuest-fiók';
        for (const [field, visible] of [[email, !user], [password, mode !== 'forgot' && !profile], [repeat, creating]]) {
            show(field.parentElement.id, visible);
            field.disabled = !visible;
            field.required = visible;
        }
        password.autocomplete = creating ? 'new-password' : 'current-password';
        password.minLength = creating ? 8 : 1;
        $('account-hint').textContent = creating ?
            'Legalább 8 karakteres jelszót adj meg.' : '';
        $('account-submit').textContent = actions[mode] || '';
        $('account-switch').textContent = mode === 'login' ? 'Elfelejtettem a jelszavam' :
            user ? 'Vissza a fiókhoz' : 'Vissza a bejelentkezéshez';
        show('account-switch', mode !== 'register' && !profile);
        status(text);
    }

    // A szerkeszthető metadata csak megjelenítésre szolgál, soha nem jogosultsághoz.
    const shortText = (value, limit) => typeof value === 'string' ?
        value.trim().replace(/\s+/g,' ').slice(0,limit) : '';
    function readProfile(account = user) {
        const data = account?.user_metadata || {};
        return {name:shortText(data.display_name,60), family:shortText(data.family_name,80)};
    }
    function initials(value) {
        return value.split(/\s+/).slice(0,2).map(word => Array.from(word)[0] || '')
            .join('').toLocaleUpperCase('hu') || 'FQ';
    }
    function loadProfileFields() {
        const data = readProfile();
        profileName.value = data.name;
        profileFamily.value = data.family;
    }
    function updateIdentity() {
        const data = readProfile();
        const name = data.name || (user ? shortText(user.email?.split('@')[0],60) : '') || 'Család';
        accountDisplayName = user ? (data.family || data.name) : '';
        if (view === 'home') $('page-title').textContent = homeTitle();
        const label = user ? 'Saját fiók' : 'Bejelentkezés';
        opener.title = settings.textContent = label;
        opener.setAttribute('aria-label', label);
        opener.classList.toggle('signed-in', Boolean(user));
        show('account-open-icon', !user);
        show('account-open-initials', Boolean(user));
        $('account-open-initials').textContent = user ? initials(name) : '';
        $('account-open-label').textContent = user ? 'Profil' : 'Belépés';
        $('account-state').textContent = user ?
            (data.name ? data.name + ' · ' : '') + (user.email || '') : 'Vendégként használod az alkalmazást.';
        $('account-address').textContent = user?.email || '';
        $('profile-display-name').textContent = user ? name : '';
        $('profile-avatar').textContent = user ? initials(name) : 'FQ';
        $('profile-family-name').textContent = user ? data.family : '';
        show('profile-family-name', Boolean(user && data.family));
    }
    function profileData(name, family) {
        return {display_name:shortText(name,60), family_name:shortText(family,80)};
    }

    function errorText(error) {
        if (error.status === 429) return 'Túl sok próbálkozás. Kérlek, várj néhány percet.';
        if (error.name === 'AuthRetryableFetchError' || !navigator.onLine)
            return 'Kapcsolódási hiba. Ellenőrizd az internetkapcsolatot, majd próbáld újra.';
        switch (error.code) {
            case 'invalid_credentials': return 'Hibás e-mail-cím vagy jelszó.';
            case 'email_not_confirmed': return 'Előbb erősítsd meg az e-mail-címed a kapott levélben.';
            case 'weak_password': return 'Válassz erősebb jelszót.';
            case 'same_password': return 'Az új jelszó térjen el a régitől.';
            case 'email_address_invalid': return 'Ellenőrizd az e-mail-címet.';
            case 'user_already_exists': return 'Próbálj bejelentkezni vagy kérj új jelszót.';
            default: return 'A művelet nem sikerült. Próbáld újra később.';
        }
    }

    async function run(operation) {
        if (busy) return;
        busy = true;
        const buttons = dialog.querySelectorAll('button:not([data-close])');
        buttons.forEach(button => button.disabled = true);
        status('Egy pillanat…');
        try {
            await operation();
        } catch (error) {
            status(errorText(error), true);
        } finally {
            busy = false;
            buttons.forEach(button => button.disabled = false);
        }
    }

    $('account-login').onclick = () => render('login');
    $('account-register').onclick = () => render('register');
    $('account-change').onclick = () => render('change');
    $('account-switch').onclick = () => render(user ? 'profile' : mode === 'login' ? 'forgot' : 'login');
    $('account-logout').onclick = () => run(async () => {
        const {error} = await client.signOut({scope: 'local'});
        if (error) throw error;
        render('login', 'Kijelentkeztél ezen az eszközön.');
    });
    form.onsubmit = event => {
        event.preventDefault();
        if (repeat.required && password.value !== repeat.value) {
            status('A két jelszó nem egyezik.', true);
            repeat.focus();
            return;
        }
        const credentials = {email: email.value.trim(), password: password.value};
        const metadata = profileData(signupName.value,signupFamily.value);
        if (mode === 'register' && !metadata.display_name) {
            status('Add meg a megjelenített nevedet.', true);
            signupName.focus();
            return;
        }
        run(async () => {
            const action = mode;
            let response;
            switch (action) {
                case 'login': response = await client.signInWithPassword(credentials); break;
                case 'register': response = await client.signUp({
                    ...credentials, options: {emailRedirectTo: redirectTo, data: metadata}
                }); break;
                case 'forgot': response = await client.resetPasswordForEmail(credentials.email, {redirectTo}); break;
                case 'change': response = await client.updateUser({password: credentials.password}); break;
                default: return;
            }
            if (response.error) throw response.error;
            if (action === 'forgot' || (action === 'register' && !response.data.session)) {
                render('login', 'Ellenőrizd a postafiókodat. A levélben kapott hivatkozást ebben a böngészőben nyisd meg.');
            } else {
                render('profile', action === 'change' ? 'Az új jelszót mentettük.' : 'Sikeresen bejelentkeztél.');
            }
        });
    };

    profileForm.onsubmit = event => {
        event.preventDefault();
        if (!user || mode !== 'profile') return;
        const id = user.id;
        const data = profileData(profileName.value,profileFamily.value);
        if (!data.display_name) {
            status('Add meg a megjelenített nevedet.', true);
            profileName.focus();
            return;
        }
        run(async () => {
            const response = await client.updateUser({data});
            if (response.error) throw response.error;
            if (user?.id !== id) return;
            if (response.data.user?.id === id) user = response.data.user;
            updateIdentity();
            loadProfileFields();
            status('A profilodat mentettük.');
        });
    };

    status('A munkamenet ellenőrzése…');
    client.onAuthStateChange((event, session) => {
        const previous = user?.id;
        user = session?.user;
        if (previous !== user?.id) cloudJournal.switchUser(user?.id);
        updateIdentity();
        if (!user) {
            profileForm.reset();
        } else if (previous !== user.id || event === 'USER_UPDATED') {
            loadProfileFields();
        }
        if (event === 'PASSWORD_RECOVERY') {
            render('change');
            open();
        } else if (!mode || previous !== user?.id) {
            render(user ? 'profile' : 'login');
        }
    });

    // A PKCE-kódot csak az eredeti böngésző válthatja be. Ne maradjon a címsorban.
    const params = new URLSearchParams(location.search);
    const fragment = new URLSearchParams(location.hash.slice(1));
    const code = params.get('code');
    if (code || params.has('error') || fragment.has('error')) {
        const flowId = params.get('sb_flow_id') || undefined;
        history.replaceState(history.state, '', location.pathname);
        run(async () => {
            const result = code && await client.exchangeCodeForSession(code, {flowId});
            if (!result || result.error) {
                await client.initialize();
                if (!mode) render('login');
                status('A hivatkozás lejárt, vagy másik böngészőből nyitottad meg. Próbálj bejelentkezni, vagy kérj új hivatkozást.', true);
            } else if (mode !== 'change') {
                status('Sikeresen bejelentkeztél.');
            }
            open();
        });
    }
})();
