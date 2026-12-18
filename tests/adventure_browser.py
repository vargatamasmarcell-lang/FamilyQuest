"""Kalandkereső ismert távolságokkal, külső hely- és navigációs szolgáltatás nélkül."""
import json
import sys
from pathlib import Path
from urllib.parse import urlparse, parse_qs

from playwright.sync_api import expect


sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scripts.roads import encode


def check_adventure(browser, url, width, height, mock_map, key):
    page = browser.new_page(viewport=dict(width=width, height=height),
                            is_mobile=width < 701, has_touch=width < 701,
                            service_workers='block')
    page.set_default_timeout(7000)
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    mock_map(page)
    names = ['zoo', 'castle', 'food', 'park', 'play', 'water', 'museum']
    offsets = [0, .01, .02, .07, .16, .36, .72]
    fail = True
    # A legrövidebb út 0-ból 2-be az 1-es csomóponton keresztül vezet.
    # A 2 -> 3 szakasz egyirányú. Visszafelé csak a hosszabb kerülő járható.
    nodes = list(range(7))
    coords = {i: (1900000, 4700000 + round(y * 100000)) for i, y in enumerate(offsets)}
    edges = {
        0: [(1, 13000, 0), (2, 39500, 0)],
        1: [(2, 16000, 0)],
        2: [(3, 60000, 1)],
        3: [(4, 117000, 0), (2, 150000, 3)],
        4: [(5, 245000, 0)],
        5: [(6, 480000, 0)]
    }
    roads = encode(nodes, edges, coords)
    road_failed = True

    def serve_roads(route):
        if road_failed:
            route.fulfill(status=503, body='')
        else:
            route.fulfill(body=roads, content_type='application/octet-stream')

    page.context.route('**/data/roads.bin', serve_roads)

    def serve(route):
        name = route.request.url.split('/')[-1].split('.')[0]
        requests.append(name)
        if name == 'museum' and fail:
            return route.fulfill(status=503, body='')
        i = names.index(name)
        point = dict(type='node', id=i+1, lat=47+offsets[i], lon=19,
                     tags={'name': 'Hely ' + name}, city='Próbaváros' if not i else 'Másik')
        route.fulfill(json={'elements': [point]})

    page.route('**/data/*.json', serve)
    saved = [
        dict(id='osm:node:1', name='Régi saját név', category='zoo', lat=47, lng=19,
             status='visited', notes='Emlék', photo='data:image/jpeg;base64,AABB'),
        dict(id='manual', name='Hely castle', category='castle', lat=47.0101, lng=19,
             status='visited', favorite=True),
        dict(id='osm:node:3', name='Hely food', category='food', lat=47.02, lng=19,
             status='planned')]
    page.add_init_script('if (!localStorage.getItem(' + json.dumps(key) + ')) localStorage.setItem('
                         + json.dumps(key) + ',' + json.dumps(json.dumps(saved)) + ');')
    page.add_init_script("""{
        window.positions = [];
        Object.defineProperty(navigator,'geolocation',{value:{
            getCurrentPosition:(ok,fail)=>window.positions.push({ok,fail})
        }});
    }""")
    page.goto(url)
    page.click('#adventure-open')
    expect(page.locator('#trip-failed')).to_contain_text('múzeum')
    assert page.evaluate('positions.length') == 0
    fail = False
    page.click('#trip-failed button')
    expect(page.locator('#trip-category option')).to_have_count(8)
    expect(page.locator('#trip-input')).to_be_enabled()
    expect(page.locator('#trip-failed')).to_be_hidden()
    expect(page.locator('#trip-road-error')).to_be_visible()
    expect(page.locator('.trip-distance')).to_have_count(0)
    page.click('#trip-air')
    expect(page.locator('#trip-mode')).to_have_text('Légvonalban')
    page.click('#trip-center')
    expect(page.locator('#trip-retry')).to_be_visible()
    road_failed = False
    page.click('#trip-retry')
    page.click('#trip-gps')
    page.evaluate('positions[0].fail({code:1})')
    expect(page.locator('#trip-message')).to_contain_text('nem elérhető')
    page.click('#trip-gps')
    page.evaluate('positions[1].ok({coords:{latitude:47,longitude:19}})')
    expect(page.locator('#trip-origin')).to_contain_text('Saját helyem')
    count = page.locator('#trip-count')
    for radius, number in [(100, 5), (50, 4), (25, 3), (10, 2), (5, 1)]:
        page.locator('#trip-radius').get_by_text(f'{radius} km', exact=True).click()
        expect(count).to_have_text(f'{number} találat')
    expect(page.locator('#trip-mode')).to_have_text('Becsült autóút')
    expect(page.locator('.trip-distance')).to_have_text('kb. 2,9 km')
    expect(page.locator('.trip-save')).to_have_text('Bakancslistán')
    page.uncheck('#trip-hide')
    expect(count).to_have_text('3 találat')
    expect(page.locator('.trip-distance').first).to_have_text('kb. 0 m')
    page.click('#surprise')
    expect(page.locator('.trip-title')).to_contain_text('Hely food')
    page.click('#trip-all')
    page.select_option('#trip-category', 'castle')
    expect(page.locator('#surprise')).to_be_disabled()
    expect(page.locator('.trip-save')).to_have_text('Meglátogatva')
    page.check('#trip-hide')
    expect(count).to_have_text('0 találat')
    page.select_option('#trip-category', '')
    page.click('#trip-center')
    expect(page.locator('#trip-origin')).to_contain_text('Térkép közepe')
    page.fill('#trip-input', 'ismeretlen')
    page.click('#trip-town button')
    expect(page.locator('#trip-message')).to_contain_text('nem szerepel')
    page.click('#trip-gps')
    page.fill('#trip-input', 'probavaros')
    page.press('#trip-input', 'Enter')
    page.evaluate('positions[2].ok({coords:{latitude:46,longitude:18}})')
    expect(page.locator('#trip-origin')).to_contain_text('Próbaváros')
    page.locator('#trip-radius').get_by_text('10 km', exact=True).click()
    expect(count).to_have_text('2 találat')
    page.click('#surprise')
    first = page.locator('.trip-title').inner_text()
    page.click('#surprise')
    assert page.locator('.trip-title').inner_text() != first
    page.click('#trip-all')
    assert page.locator('#adventure').evaluate('d=>d.scrollWidth <= d.clientWidth')
    links = page.locator('.trip-card').last.locator('a')
    for i, (host, param) in enumerate([('www.google.com', 'destination'), ('www.waze.com', 'll')]):
        dest = urlparse(links.nth(i).get_attribute('href'))
        assert dest.scheme == 'https' and dest.hostname == host
        assert parse_qs(dest.query)[param] == ['47.07,19']
        assert 'origin' not in parse_qs(dest.query)
    page.locator('.trip-title').last.click()
    expect(page.locator('#map-place .route-links a')).to_have_count(2)
    page.click('#place-close')
    assert page.evaluate('map.getZoom()') >= 16
    page.click('#adventure-open')
    # A felugró adatlap eltolhatja a térkép közepét. Pontos indulás a 3-as csomópontról.
    page.click('#trip-gps')
    page.evaluate('positions[3].ok({coords:{latitude:47.07,longitude:19}})')
    page.select_option('#trip-category', 'food')
    expect(count).to_have_text('0 találat')
    page.locator('#trip-radius').get_by_text('25 km', exact=True).click()
    expect(page.locator('.trip-distance')).to_have_text('kb. 15 km')
    page.select_option('#trip-category', 'park')
    page.locator('button.trip-save').evaluate('b=>{b.click(); b.click()}')
    expect(page.locator('span.trip-save')).to_have_text('Bakancslistán')
    records = page.evaluate('k=>JSON.parse(localStorage.getItem(k))', key)
    assert len(records) == 4 and records[3]['status'] == 'planned'
    assert records[3]['id'] == 'osm:node:4'
    assert all(all(records[i][k] == v for k,v in p.items()) for i,p in enumerate(saved))
    assert all(requests.count(n) == 1 for n in names[:-1]), requests
    page.reload()
    page.click('#adventure-open')
    page.fill('#trip-input', 'Próbaváros')
    page.press('#trip-input', 'Enter')
    page.select_option('#trip-category', 'park')
    expect(page.locator('span.trip-save')).to_have_text('Bakancslistán')
    page.locator('.trip-title').click()
    page.get_by_role('button', name='Részletek', exact=True).click()
    expect(page.locator('#detail-content .route-links a')).to_have_count(2)
    # Térképhiba mellett is használható a településkeresés a valódi JSON-okkal.
    page.unroute('**/data/*.json')
    page.context.unroute('**/data/roads.bin')
    page.route('**/vendor/leaflet.js', lambda route: route.abort())
    page.reload()
    page.click('#adventure-open')
    expect(page.locator('#trip-center')).to_be_disabled()
    page.fill('#trip-input', 'budapest')
    page.press('#trip-input', 'Enter')
    expect(page.locator('.trip-card')).to_have_count(8, timeout=20000)
    expect(page.locator('.trip-distance .map-icon')).to_have_count(8)
    expect(page.locator('#trip-road-error')).to_be_hidden()
    page.click('#trip-more')
    expect(page.locator('.trip-card')).to_have_count(16)
    assert not errors, errors
    page.close()
    print(width, 'Kalandkereső OK')
