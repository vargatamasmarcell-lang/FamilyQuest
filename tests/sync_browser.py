"""Két külön böngészőprofil, valódi AuthClient és szimulált Supabase REST-végpont."""
import json
from urllib.parse import urlsplit
from playwright.sync_api import expect
from auth_browser import PUBLIC, REF, USER, PASSWORD, session


def check_sync(browser, url, mock_map, key):
    server = dict(revision=0, places=[], down=False)
    requests, errors = [], []

    def respond(route):
        req = route.request
        endpoint = urlsplit(req.url).path
        assert req.headers['apikey'] == PUBLIC
        if endpoint == '/auth/v1/token':
            return route.fulfill(json=session())
        if endpoint == '/auth/v1/logout':
            return route.fulfill(status=204)
        assert endpoint == '/rest/v1/rpc/familyquest_sync', endpoint
        assert req.headers['authorization'].startswith('Bearer ')
        body = req.post_data_json
        requests.append(body)
        assert body['p_owner'] == USER['id']
        if server['down']:
            return route.fulfill(status=503, body='Unavailable')
        if server['revision'] != body['p_revision']:
            return route.fulfill(json=dict(revision=server['revision'], places=server['places']))
        if 'p_places' in body:
            server['revision'] += 1
            server['places'] = body['p_places']
            return route.fulfill(json=dict(revision=server['revision'], saved=True))
        route.fulfill(json=dict(revision=server['revision']))

    def settings(page):
        page.locator('nav:visible button').last.click()

    def device(width, guest):
        page = browser.new_page(viewport=dict(width=width, height=840), has_touch=width<701,
                                is_mobile=width<701, service_workers='block')
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('dialog', lambda d: d.accept())
        mock_map(page)
        page.route('https://*.supabase.co/**', respond)
        config = dict(projectRef=REF, publishableKey=PUBLIC)
        page.route('**/supabase-config.js', lambda r: r.fulfill(
            body='window.familyQuestSupabase='+json.dumps(config), content_type='text/javascript'))
        page.goto(url)
        page.evaluate('([k,v])=> localStorage.setItem(k,v)', [key, json.dumps(guest)])
        page.reload()
        page.click('#account-open')
        page.fill('#account-email', USER['email'])
        page.fill('#account-password', PASSWORD)
        page.click('#account-submit')
        page.click('#account-sync')
        expect(page.locator('#sync-enable')).to_be_enabled()
        expect(page.locator('#sync-copy')).not_to_be_checked()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        return page

    def synced(page):
        expect(page.locator('#sync-status')).to_have_text('Szinkronizálva', timeout=12000)

    def edit(page, notes):
        page.evaluate("openDetail('old')")
        page.click('#edit')
        page.fill('[name=notes]', notes)
        page.click('#save')
        expect(page.locator('#editor')).to_be_hidden()

    guest = [dict(id='old', name='Naplemente', lat=47.5, lng=19.05, status='visited',
                  photo='data:image/jpeg;base64,/9j/2Q==', created=123),
             dict(id='sample', name='Mintahely', lat=46, lng=18, demo=True)]
    phone = device(360, guest)
    desktop = device(1280, [dict(id='private', name='Vendéghely', lat=46, lng=18)])
    assert not requests
    phone.check('#sync-copy')
    phone.click('#sync-enable')
    synced(phone)
    assert len(server['places']) == 1 and server['places'][0]['photo'] == guest[0]['photo']
    desktop.click('#sync-enable')
    synced(desktop)
    assert desktop.evaluate('places.map(p=>p.id)') == ['old']
    assert desktop.evaluate('places[0].photo') == guest[0]['photo']
    assert not any('Vendéghely' in str(req) for req in requests)

    # Offline változás, újratöltés és közben ugyanazt a helyet szerkesztő másik eszköz.
    phone.context.set_offline(True)
    edit(phone, 'Telefon')
    expect(phone.locator('#sync-status')).to_contain_text('küldésre vár')
    edit(desktop, 'Asztali')
    synced(desktop)
    assert server['places'][0]['notes'] == 'Asztali'
    server['down'] = True
    phone.context.set_offline(False)
    phone.reload()
    settings(phone)
    expect(phone.locator('#sync-status')).to_contain_text('nem sikerült', timeout=9000)
    assert phone.evaluate('places[0].notes') == 'Telefon'
    server['down'] = False
    phone.click('#sync-now')
    synced(phone)
    assert sorted(p['notes'] for p in server['places']) == ['Asztali', 'Telefon']
    desktop.click('#sync-now')
    desktop.wait_for_function('places.length===2')
    synced(desktop)

    # A törlés terjed, a változatlan eszköz nem támasztja fel a helyet.
    desktop.evaluate("openDetail('old')")
    desktop.click('#delete')
    expect(desktop.locator('#detail')).to_be_hidden()
    synced(desktop)
    phone.click('#sync-now')
    phone.wait_for_function('places.length===1 && places[0].notes==="Telefon"')
    synced(phone)
    assert len(server['places']) == 1
    desktop.click('#sync-stop')
    expect(desktop.locator('#sync-enable')).to_be_visible()
    assert desktop.evaluate('places.map(p=>p.id)') == ['private']
    phone.click('#account-settings')
    phone.click('#account-logout')
    expect(phone.locator('#account-form')).to_be_visible()
    assert phone.evaluate('places.map(p=>p.id)') == ['old', 'sample']
    assert json.loads(phone.evaluate('key=>localStorage.getItem(key)', key)) == guest
    assert not errors, errors
    for page in [desktop, phone]:
        page.close()
    print('Két eszköz, fotó, offline mód, újratöltés, ütközés, törlés, kijelentkezés OK')
