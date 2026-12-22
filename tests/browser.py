"""Böngészőteszt valódi Leaflettel és generált JSON-okkal, külső csempeletöltés nélkül."""
import json
import shutil
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

from auth_browser import check_auth
from sync_browser import check_sync
from map_browser import check_styles
from county_browser import check_counties
from adventure_browser import check_adventure
from weather_browser import check_weather
from planner_browser import check_planner
from facilities_browser import check_facilities, check_family_filters

KEY = 'familyquest.places.v1'
TILE = Path('icons/icon-192.png').read_bytes()


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def mock_tiles(page):
    page.route('https://tile.openstreetmap.org/**',
               lambda route: route.fulfill(body=TILE, content_type='image/png'))


def mock_map(page):
    # A teljes korábbi tesztsor WebGL nélküli eszközt is lefed.
    page.add_init_script("""{
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function(type, ...args) {
            return type.includes('webgl') ? null : original.call(this,type,...args);
        };
    }""")
    mock_tiles(page)
    page.route('https://tiles.openfreemap.org/**', lambda route: route.abort())


def check(browser, url, width, height):
    mobile = width < 701
    page = browser.new_page(viewport=dict(width=width, height=height),
                            is_mobile=mobile, has_touch=mobile)
    page.set_default_timeout(6000)
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: requests.append(r.url))
    mock_map(page)
    nav = '#mobile-nav' if mobile else '#desktop-nav'
    info = page.locator('#result-info')
    scope = page.locator('#scope')
    search = page.locator('#search')
    retry = page.locator('#retry')
    counts = {p.stem: len(json.loads(p.read_text())['elements'])
              for p in Path('data').glob('*.json')}
    total = sum(counts.values()) + 1  # A saját, korábban elmentett hely is látható.

    def count_is(n):
        page.wait_for_function("""n => document.getElementById('result-info')
            .textContent.replace(/\\s/g,'').startsWith(n+'hely')""", arg=n)

    def category(key):
        return page.locator(f'#filters [data-key="{key}"]')

    def ratios(key):
        return page.locator(f'#ratios [data-key="{key}"]')

    page.goto(url)
    page.wait_for_function('window.L && document.querySelector(".discovery")')
    page.wait_for_function('navigator.serviceWorker.controller !== null')
    expect(page.locator('#map-frame')).to_have_attribute('data-basemap', 'osm')
    expect(page.locator('.leaflet-tile-loaded').first).to_be_attached()
    # Üres tárhellyel is az egész ország látszik, kiválasztás után is.
    country_count = sum(counts.values())
    expect(category('all')).to_have_attribute('aria-pressed', 'true')
    count_is(country_count)
    expect(scope).to_have_value('country')
    expect(page.locator('.cluster').first).to_be_attached()
    category('zoo').click()
    count_is(counts['zoo'])
    category('all').click()
    count_is(country_count)
    expect(page.locator('.cluster').first).to_be_attached()
    category('zoo').click()
    category('zoo').click()
    count_is(country_count)
    search.fill('nincsilyenhely123')
    count_is(0)
    search.fill('')
    count_is(country_count)
    assert all(requests.count(url + f'data/{k}.json') == 1 for k in counts)

    page.evaluate('''key => {
      localStorage.setItem(key, JSON.stringify([{id:"old", name:"Régi emlék", city:"Pécs",
        lat:46.07, lng:18.23, category:"nature", status:"visited", favorite:true,
        notes:"Megőrzendő", created:123, rating:5}]));
    }''', KEY)
    page.click('#theme')
    page.reload()
    expect(page.locator('html')).to_have_attribute('data-theme', 'light')
    expect(page.locator('#places')).to_contain_text('Régi emlék')
    original = page.evaluate('key => localStorage.getItem(key)', KEY)
    count_is(total)
    # A mentett helyekre szűkítve az Összes is csak a mentéseket mutatja.
    requests.clear()
    scope.select_option('saved')
    count_is(1)
    category('zoo').click()
    count_is(0)
    category('all').click()
    count_is(1)
    # A mentett jelölő és teljes képernyőn az adatlap is megnyitható.
    page.click('#fit')
    page.wait_for_function('!map._animatingZoom')
    page.click('#expand-map')
    page.wait_for_function('map.getSize().x === innerWidth')
    page.locator('#map .custom-pin').click()
    expect(page.locator('#place-sheet')).to_be_visible()
    expect(page.locator('#map-place-name')).to_have_text('Régi emlék')
    page.click('#map-place .primary')
    expect(page.locator('#detail-title')).to_contain_text('Régi emlék')
    page.click('[data-close=detail]')
    page.click('#place-close')
    expect(page.locator('.selected-pin')).to_have_count(0)
    page.click('#expand-map')
    page.wait_for_function('map.getSize().x < innerWidth')
    search.fill('pecs regi')
    expect(page.locator('.suggestion')).to_contain_text('Régi emlék')
    assert not any('/data/' in req for req in requests)
    search.fill('')
    count_is(1)
    requests.clear()
    # Részleges hiba esetén a többi kategória és az újrapróbálás is használható.
    for status, body in [(503, ''), (200, '{'), (200, '{"elements":[]}')]:
        page.route('**/data/zoo.json',
                   lambda route: route.fulfill(status=status, body=body), times=1)
        if status == 503:
            page.reload()
        else:
            retry.click()
        expect(retry).to_be_visible()
        expect(info).to_contain_text('Állatkert')
        count_is(total - counts['zoo'])
    retry.click()
    count_is(total)
    expect(retry).to_be_hidden()
    page.locator(nav + ' button').nth(1).click()
    count_is(total)
    expect(scope).to_have_value('country')
    assert original == page.evaluate('key => localStorage.getItem(key)', KEY)
    assert 0 < page.locator('.cluster').count() < 200
    zoom = page.evaluate('map.getZoom()')
    page.locator('.cluster').first.click()
    page.wait_for_function('z => map.getZoom() > z', arg=zoom)
    page.wait_for_function('!map._animatingZoom')

    category('museum').click()
    count_is(counts['museum'])
    category('castle').click()
    count_is(counts['museum'] + counts['castle'])
    expect(category('museum')).to_have_attribute('aria-pressed', 'true')
    for key in counts:
        category('all').click()
        category(key).click()
        count_is(counts[key])
        assert requests.count(url + f'data/{key}.json') == (4 if key == 'zoo' else 1)
    assert not any('overpass' in req.lower() for req in requests)
    category('all').click()
    count_is(total)
    page.evaluate('void map.setView([47.4979,19.0402], 14, {animate:false})')
    scope.select_option('local')
    south, west, north, east = page.evaluate('''() => {
        const b=map.getBounds();
        return [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()];
    }''')
    count_is(sum(south <= e['lat'] <= north and west <= e['lon'] <= east
                 for path in Path('data').glob('*.json')
                 for e in json.loads(path.read_text())['elements']))
    page.evaluate('void map.setView([0,0],14,{animate:false})')
    count_is(0)
    scope.select_option('country')
    count_is(total)
    search.fill('nincsilyenhely123')
    count_is(0)
    expect(page.locator('#suggestions')).to_contain_text('Nincs ilyen hely')
    search.fill('budapest')
    expect(page.locator('.suggestion').first).to_be_visible()
    search.fill('budapest foldalatti vasuti')
    option = page.locator('.suggestion').first
    expect(option).to_contain_text('Földalatti Vasúti Múzeum')
    expect(option).to_contain_text('Budapest')
    if mobile:
        option.tap()
    else:
        search.press('ArrowDown')
        search.press('Enter')
    panel = page.locator('#map-place')
    expect(panel).to_contain_text('Földalatti Vasúti Múzeum')
    expect(panel.locator('.route-links a')).to_have_count(2)
    expect(panel.locator('.plan-add')).to_be_visible()
    expect(panel.locator('.weather-open')).to_be_visible()
    expect(panel.locator('.discovery-save')).to_have_count(2)
    assert panel.evaluate('p => p.scrollWidth <= p.clientWidth')
    card = panel.bounding_box()
    pin = page.locator('.selected-pin').bounding_box()
    if mobile:
        assert card['width'] >= width - 4 and pin['y'] + pin['height'] < card['y']
    else:
        expect(page.locator('#list-panel')).to_be_hidden()
        assert card['width'] >= 370 and pin['x'] + pin['width'] < card['x']
    assert page.evaluate('map.getZoom()') >= 16
    page.locator('.discovery-save').first.click()
    expect(page.locator('[name=status]')).to_have_value('planned')
    page.click('#save')
    page.reload()
    page.locator(nav + ' button').nth(4).click()
    expect(page.locator('#ratios .ratio')).to_have_count(7)
    expect(ratios('museum')).to_contain_text(f"0 / {counts['museum']} · 0%")
    page.locator(nav + ' button').nth(3).click()
    expect(page.locator('#places .place')).to_have_count(1)
    page.click('#places .place')
    page.click('#detail-content .primary')
    page.click('#edit')
    page.fill('[name=notes]', 'Közös látogatás')
    page.click('#save')
    saved = page.evaluate('key => JSON.parse(localStorage.getItem(key))', KEY)
    assert saved[0]['notes'] == 'Megőrzendő' and saved[0]['favorite']
    assert saved[1]['id'].startswith('osm:') and saved[1]['status'] == 'visited'
    assert saved[1]['notes'] == 'Közös látogatás'
    page.locator(nav + ' button').nth(4).click()
    expect(ratios('museum')).to_contain_text(f"1 / {counts['museum']}")
    expect(ratios('museum')).not_to_contain_text('· 0%')
    def nav_icons(selector):
        return page.locator(selector + ' .nav-icon svg').evaluate_all('icons => icons.map(icon => icon.outerHTML)')

    assert nav_icons('#desktop-nav') == nav_icons('#mobile-nav')
    for i, label in enumerate(['Főoldal', 'Térkép', 'Élmények', 'Bakancslista', 'Statisztika', 'Beállítás']):
        button = page.locator(nav + ' button').nth(i)
        expect(button).to_have_accessible_name(label)
        button.click()
        expect(button).to_have_attribute('aria-current', 'page')
        expect(button.locator('.nav-icon svg')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (width, i)
    page.on('dialog', lambda dialog: dialog.accept())
    with page.expect_download() as download:
        page.click('#export')
    backup = download.value.path()
    assert json.loads(backup.read_text())['places'] == saved
    page.click('#demo')
    page.set_input_files('#import-file', backup)
    expect(page.locator('#toast')).to_have_text('Mentés visszaállítva.')
    assert page.evaluate('key => JSON.parse(localStorage.getItem(key))', KEY) == saved
    page.locator(nav + ' button').nth(2).click()
    page.locator('#places .place').first.click()
    page.click('#delete')
    expect(page.locator('#places .place')).to_have_count(1)
    page.click('#add')
    page.fill('[name=name]', 'Térképes próba')
    page.click('#editor-pick')
    page.locator('#map').click(position={'x': 70, 'y': 120})
    expect(page.locator('[name=name]')).to_have_value('Térképes próba')
    page.click('#save')
    assert len(page.evaluate('key => JSON.parse(localStorage.getItem(key))', KEY)) == 2
    # Ugyanazon a ponton két különböző adatlap is megnyitható.
    page.evaluate('''key => {
      const both = ['Első', 'Második'].map(name => ({
        id:name, name, lat:47.5, lng:19.1, category:'museum', status:'visited'
      }));
      localStorage.setItem(key, JSON.stringify(both));
    }''', KEY)
    page.reload()
    scope.select_option('saved')
    count_is(2)
    page.click('#fit')
    page.wait_for_function('!map._animatingZoom')
    page.locator('.cluster').first.click()
    expect(page.locator('.cluster-list button')).to_have_count(2)
    page.locator('.cluster-list button').last.click()
    expect(page.get_by_role('button', name='Részletek', exact=True)).to_be_visible()
    page.evaluate("key => localStorage.setItem(key, 'invalid')", KEY)
    page.reload()
    page.locator(nav + ' button').nth(5).click()
    page.click('#demo')
    assert page.evaluate('key => localStorage.getItem(key)', KEY) == 'invalid'
    assert not errors, errors
    print(width, 'OK', counts)
    page.close()


if __name__ == '__main__':
    # A böngésző párhuzamos fájlkéréseit lassabb gépen is fogadja a helyi tesztkiszolgáló.
    ThreadingHTTPServer.request_queue_size = 128
    with ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        chrome = shutil.which('google-chrome') or shutil.which('chromium')
        browser = pw.chromium.launch(executable_path=chrome, args=['--enable-unsafe-swiftshader'])
        for size in [(1366, 850), (390, 844)]:
            url = f'http://127.0.0.1:{server.server_port}/'
            check_styles(browser, url, *size, mock_tiles)
            check_counties(browser, url, *size, mock_map, KEY)
            check_adventure(browser, url, *size, mock_map, KEY)
            check_weather(browser, url, *size, mock_map, KEY)
            check_planner(browser, url, *size, mock_map, KEY)
            check_facilities(browser, url, *size, mock_map, KEY)
            check_family_filters(browser, url, *size, mock_map, KEY)
            check(browser, url, *size)
            check_auth(browser, url, *size, mock_map, KEY)
        check_sync(browser, url, mock_map, KEY)
        browser.close()
        server.shutdown()
