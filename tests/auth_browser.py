"""Valódi AuthClient, kizárólag helyben szimulált Supabase-válaszokkal."""
import base64
import hashlib
import json
import time
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect

REF = 'abcdefghijklmnopqrst'
PUBLIC = 'sb_publishable_test_only'
USER = dict(id='test-user', email='test@example.invalid', aud='authenticated')
PASSWORD = 'test-password'


def encode(data):
    return base64.urlsafe_b64encode(data).decode().rstrip('=')


def session(user=USER):
    claims = dict(sub=user['id'], exp=int(time.time()) + 3600, role='authenticated')
    token = '.'.join(encode(json.dumps(part).encode()) for part in
                     [dict(alg='HS256'), claims, 'test'])
    return dict(user=user, access_token=token, token_type='bearer',
                expires_in=3600, refresh_token='test-refresh')


def check_auth(browser, url, width, height, mock_map, key):
    mobile = width < 701
    page = browser.new_page(viewport=dict(width=width, height=height),
                            is_mobile=mobile, has_touch=mobile, service_workers='block')
    page.set_default_timeout(6000)
    errors, requests, challenges = [], [], []
    server_user = {**USER, "user_metadata": {}}
    page.on('pageerror', lambda e: errors.append(str(e)))
    mock_map(page)

    def respond(route):
        request = route.request
        endpoint = urlsplit(request.url)
        assert endpoint.hostname == REF + '.supabase.co'
        assert request.headers['apikey'] == PUBLIC
        assert 'Régi emlék' not in (request.post_data or '') and 'image/jpeg' not in (request.post_data or '')
        path = endpoint.path.split('/')[-1]
        params = parse_qs(endpoint.query)
        requests.append(path)
        if path in ('signup', 'recover'):
            body = request.post_data_json
            assert body['email'] == USER['email'] and body['code_challenge_method'] == 's256'
            assert params['redirect_to'] == [url]
            challenges.append(body['code_challenge'])
            if path == 'signup':
                assert body['data'] == dict(display_name='Tomi', family_name='Varga család')
                server_user['user_metadata'] = body['data']
            route.fulfill(json=server_user if path == 'signup' else {})
        elif path == 'token':
            body = request.post_data_json
            if params['grant_type'] == ['pkce']:
                assert encode(hashlib.sha256(body['code_verifier'].encode()).digest()) == challenges.pop()
            else:
                assert params['grant_type'] == ['password']
                if body['password'] != PASSWORD:
                    route.fulfill(status=400, headers={'X-Supabase-Api-Version': '2024-01-01',
                                                     'Access-Control-Expose-Headers': 'X-Supabase-Api-Version'},
                                  json=dict(code='invalid_credentials', message='invalid'))
                    return
            route.fulfill(json=session(server_user))
        elif path == 'user':
            assert request.headers['authorization'].startswith('Bearer ')
            assert request.method == 'PUT'
            body = request.post_data_json
            if 'data' in body:
                assert body['data'] == dict(display_name='Tamás Varga', family_name='Varga kalandok')
                server_user['user_metadata'].update(body['data'])
            else:
                assert body['password'] == 'new-password'
            route.fulfill(json=server_user)
        elif path == 'logout':
            assert params['scope'] == ['local']
            route.fulfill(status=204)
        else:
            raise AssertionError(path)

    page.route('https://*.supabase.co/**', respond)
    config = dict(projectRef='', publishableKey='')
    page.route('**/supabase-config.js', lambda route: route.fulfill(
        body='window.familyQuestSupabase=' + json.dumps(config), content_type='text/javascript'))
    page.goto(url)
    page.click('#account-open')
    message = page.locator('#account-message')
    expect(page.locator('#account-form')).to_be_hidden()
    expect(message).to_contain_text('nem érhető el')
    expect(page.locator('#account-title')).to_have_text('Helyi mentés')
    expect(page.locator('#sync-panel')).to_be_hidden()
    expect(page.locator('#account .account-note')).to_contain_text('JSON-mentés')
    assert not requests
    original = json.dumps([dict(id='old', name='Régi emlék', lat=46, lng=18,
                                photo='data:image/jpeg;base64,AAAA')])
    page.evaluate('([k,v])=>localStorage.setItem(k,v)', [key, original])
    config.update(projectRef=REF, publishableKey=PUBLIC)
    page.reload()
    if mobile:
        page.click('#theme')
    page.click('#account-open')
    page.click('#account-register')
    page.fill('#account-name', 'Tomi')
    page.fill('#account-family', 'Varga család')
    page.fill('#account-email', USER['email'])
    page.fill('#account-password', PASSWORD)
    assert page.evaluate('document.querySelector("#account").scrollWidth <= document.querySelector("#account").clientWidth')
    page.fill('#account-repeat', 'different')
    page.click('#account-submit')
    expect(message).to_contain_text('nem egyezik')
    assert not requests
    page.fill('#account-repeat', PASSWORD)
    page.click('#account-submit')
    expect(message).to_contain_text('postafiókodat')
    expect(page.locator('#account-password')).to_have_value('')
    page.goto(url + '?code=test-signup')
    expect(page.locator('#account-address')).to_have_text(USER['email'])
    expect(page.locator('#profile-display-name')).to_have_text('Tomi')
    expect(page.locator('#profile-family-name')).to_have_text('Varga család')
    expect(page.locator('#profile-avatar')).to_have_text('T')
    expect(page.locator('#page-title')).to_contain_text('Varga család')
    assert page.evaluate('document.querySelector("#account").scrollWidth <= document.querySelector("#account").clientWidth')
    page.fill('#profile-name', 'Tamás Varga')
    page.fill('#profile-family', 'Varga kalandok')
    page.click('#profile-save')
    expect(message).to_contain_text('profilodat mentettük')
    expect(page.locator('#profile-display-name')).to_have_text('Tamás Varga')
    expect(page.locator('#profile-avatar')).to_have_text('TV')
    expect(page.locator('#page-title')).to_contain_text('Varga kalandok')
    expect(page).to_have_url(url)
    page.reload()
    expect(page.locator('#account-open')).to_have_attribute('aria-label', 'Saját fiók')
    expect(page.locator('#page-title')).to_contain_text('Varga kalandok')
    page.locator(('#mobile-nav' if mobile else '#desktop-nav') + ' button').nth(5).click()
    with page.expect_download() as download:
        page.click('#export')
    backup = download.value.path().read_text()
    assert json.loads(backup)['places'][0]['photo'] == json.loads(original)[0]['photo']
    assert USER['email'] not in backup and 'test-refresh' not in backup and 'access_token' not in backup
    page.click('#account-settings')
    page.click('#account-logout')
    expect(message).to_contain_text('Kijelentkeztél')
    expect(page.locator('#profile-display-name')).to_have_text('')
    expect(page.locator('#account-open-initials')).to_be_hidden()
    page.fill('#account-email', USER['email'])
    page.fill('#account-password', 'incorrect')
    page.click('#account-submit')
    expect(message).to_contain_text('Hibás')
    page.fill('#account-password', PASSWORD)
    page.click('#account-submit')
    expect(page.locator('#account-profile')).to_be_visible()
    expect(page.locator('#profile-name')).to_have_value('Tamás Varga')
    expect(page.locator('#profile-family')).to_have_value('Varga kalandok')
    page.click('#account-logout')
    page.click('#account-switch')
    page.fill('#account-email', USER['email'])
    page.click('#account-submit')
    expect(message).to_contain_text('postafiókodat')
    page.goto(url + '?code=test-recovery')
    expect(page.locator('#account-title')).to_have_text('Új jelszó')
    for field in ['password', 'repeat']:
        page.fill('#account-' + field, 'new-password')
    page.click('#account-submit')
    expect(message).to_contain_text('mentettük')
    page.click('#account-logout')
    expect(message).to_contain_text('Kijelentkeztél')
    assert page.evaluate('k=>localStorage.getItem(k)', 'familyquest.auth.' + REF) is None
    page.goto(url + '?code=missing-verifier')
    expect(message).to_contain_text('lejárt')
    expect(page).to_have_url(url)
    assert page.evaluate('k=>localStorage.getItem(k)', key) == original
    assert requests == ['signup', 'token', 'user', 'logout', 'token', 'token', 'logout',
                        'recover', 'token', 'user', 'logout'], requests
    assert not errors, errors
    page.close()
    print(width, 'Supabase Auth OK (szimulált API)')
