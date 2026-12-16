"""Böngészőteszt valódi Leaflettel és generált JSON-okkal, külső csempeletöltés nélkül."""
import json
import shutil
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import urlopen

from playwright.sync_api import sync_playwright, expect

KEY = 'familyquest.places.v1'
LEAFLET = 'https://unpkg.com/leaflet@1.9.4/dist/'
ASSETS = {name: urlopen(LEAFLET + name, timeout=30).read()
          for name in ['leaflet.css', 'leaflet.js']}
TILE = Path('icons/icon-192.png').read_bytes()


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check(browser, url, width, height):
    mobile = width < 701
    page = browser.new_page(viewport=dict(width=width, height=height),
                            is_mobile=mobile, has_touch=mobile)
    page.set_default_timeout(6000)
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: requests.append(r.url))
    page.route(LEAFLET + '*', lambda route: route.fulfill(
        body=ASSETS[route.request.url.split('/')[-1]],
        content_type='text/css' if route.request.url.endswith('.css') else 'text/javascript'))
    page.route('https://tile.openstreetmap.org/**',
               lambda route: route.fulfill(body=TILE, content_type='image/png'))
    page.goto(url)
    page.wait_for_function('window.L && document.querySelector(".discovery")')
    page.wait_for_function('navigator.serviceWorker.controller !== null')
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
    nav = '#mobile-nav' if mobile else '#desktop-nav'
    page.locator(nav + ' button').nth(1).click()
    discovery = page.locator('.discovery')
    select = discovery.locator('select').first
    load = discovery.locator('.primary')
    info = discovery.locator('[role=status]')
    # Hálózati hiba vagy hibás JSON után sem maradhat beragadva a gomb.
    for status, body, message in [(503, '', 'HTTP 503'), (200, '{', 'Hibás adatfájl'),
                                  (200, '{"elements":[]}', 'Üres vagy hibás')]:
        page.route('**/data/zoo.json',
                   lambda route: route.fulfill(status=status, body=body), times=1)
        load.click()
        expect(info).to_contain_text(message)
        expect(load).to_be_enabled()
    requests.clear()
    for key in ['zoo', 'castle', 'food', 'park', 'play', 'water', 'museum']:
        elements = json.loads(Path(f'data/{key}.json').read_text())['elements']
        select.select_option(key)
        local = key in ('food', 'play')
        scope = discovery.locator('select').last
        if local:
            expect(scope).to_be_disabled()
            page.evaluate('void map.setView([47.4979,19.0402], 13, {animate:false})')
        else:
            scope.select_option('country')
        for attempt in range(2):
            if local and attempt:
                page.evaluate('void map.setView([47.51,19.06], 13, {animate:false})')
            total = len(elements)
            if local:
                south, west, north, east = page.evaluate('''() => {
                    const b=map.getBounds();
                    return [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()];
                }''')
                total = sum(south <= e['lat'] <= north and west <= e['lon'] <= east
                            for e in elements)
            load.click()
            expect(info).to_contain_text(f': {total} találat · {total} látható')
            assert page.evaluate('''() => Object.values(map._layers)
                .filter(m => m instanceof L.CircleMarker).length''') == total
        assert requests.count(url + f'data/{key}.json') == 1, (key, requests)
        print(width, key, total)
    assert not any('overpass' in req.lower() for req in requests)
    assert original == page.evaluate('key => localStorage.getItem(key)', KEY)
    page.fill('#search', 'nincsilyenhely123')
    expect(info).to_contain_text('· 0 látható')
    page.fill('#search', '')
    page.evaluate('''() => {
        const m = Object.values(map._layers).find(m => m instanceof L.CircleMarker);
        map.setView(m.getLatLng(), 16, {animate:false});
        m.openPopup();
    }''')
    page.locator('.discovery-save').first.click()
    expect(page.locator('[name=status]')).to_have_value('planned')
    page.click('#save')
    page.reload()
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
    for i in range(6):
        page.locator(nav + ' button').nth(i).click()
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
    page.evaluate("key => localStorage.setItem(key, 'invalid')", KEY)
    page.reload()
    page.locator(nav + ' button').nth(5).click()
    page.click('#demo')
    assert page.evaluate('key => localStorage.getItem(key)', KEY) == 'invalid'
    assert not errors, errors
    page.close()


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        chrome = shutil.which('google-chrome') or shutil.which('chromium')
        browser = pw.chromium.launch(executable_path=chrome)
        for size in [(1366, 850), (390, 844)]:
            check(browser, f'http://127.0.0.1:{server.server_port}/', *size)
        browser.close()
        server.shutdown()
