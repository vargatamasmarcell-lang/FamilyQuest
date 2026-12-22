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
                     tags={'name': 'Hely ' + name, 'opening_hours': '24/7' if name=='food' else ''}, city='Próbaváros' if not i else 'Másik')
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
    expect(page.locator('#trip-category button')).to_have_count(8)

    def category(key):
        if not page.locator('#trip-categories').evaluate('d=>d.open'):
            page.click('#trip-summary')
        page.click('#trip-category [data-key="'+key+'"]')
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
    # Ugyanazon az egyirányú szakaszon vissza csak kerülővel mehetünk.
    page.context.route('**/data/speeds.bin', lambda r:r.fulfill(status=503,body=''))
    paths = page.evaluate('''() => new Promise((resolve,reject)=>{
        const worker = new Worker('./routing.js');
        worker.onmessage = ({data})=>{worker.terminate();resolve(data.legs);};
        worker.onerror = reject;
        const a = {lat:47.03,lng:19}, b = {lat:47.06,lng:19};
        worker.postMessage({id:1,itinerary:[a,b,a]});
    })''')
    assert [leg['meters'] for leg in paths]==[3600,17400]
    assert paths[0]['fallback'] and paths[0]['seconds']==288
    assert len(paths[1]['path'])>len(paths[0]['path'])
    page.context.unroute('**/data/speeds.bin')
    page.uncheck('#trip-hide')
    expect(count).to_have_text('3 találat')
    expect(page.locator('.trip-distance').first).to_have_text('kb. 0 m')
    page.click('#surprise')
    expect(page.locator('.trip-title')).to_contain_text('Hely food')
    page.click('#trip-all')
    category('castle')
    expect(page.locator('#surprise')).to_be_disabled()
    expect(page.locator('.trip-save')).to_have_text('Meglátogatva')
    page.check('#trip-hide')
    expect(count).to_have_text('0 találat')
    category('')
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
    category('food')
    expect(count).to_have_text('1 találat')
    category('park')
    expect(count).to_have_text('2 találat')
    page.check('#trip-open')
    expect(page.locator('.trip-title')).to_contain_text('Hely food')
    page.select_option('#trip-setting','out')
    expect(count).to_have_text('0 találat')
    page.uncheck('#trip-open')
    expect(page.locator('.trip-title')).to_contain_text('Hely park')
    page.select_option('#trip-setting','in')
    expect(count).to_have_text('1 találat')
    page.select_option('#trip-setting','')
    category('')
    assert page.evaluate('''() => {
        const d = tripTime(new Date('2026-07-12T22:30:00Z'));
        return d.day===0 && d.minute===30 && tripOpen('Su 22:00-02:00',d) &&
            !tripOpen('Mo-Fr 09:00-21:00',d) && tripOpen('24/7; Mo off',d)===null &&
            tripOpen('Mo-Su 00:00-12:00,13:00-18:00; PH off',d)===null;
    }''')
    page.route('https://api.open-meteo.com/**', lambda r:r.fulfill(status=503,body=''),times=1)
    page.click('#trip-weather')
    expect(page.locator('#trip-advice')).to_contain_text('nem érhető el')
    seen = []
    def rainy(route):
        seen.append(route.request.url)
        route.fulfill(json=dict(current=dict(temperature_2m=12,weather_code=63,time='2026-11-05T12:00'),
                                daily=dict(time=['2026-11-05'],weather_code=[63],temperature_2m_min=[10],
                                           temperature_2m_max=[16],precipitation_probability_max=[85])))
    page.route('https://api.open-meteo.com/**',rainy)
    page.click('#trip-weather')
    expect(page.locator('#trip-advice')).to_contain_text('Beltéri tipp')
    expect(page.locator('.trip-title')).to_contain_text('Hely food')
    assert [parse_qs(urlparse(u).query)['latitude'][0] for u in seen]==['47.07','47.02']
    page.click('#trip-all')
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
    category('food')
    expect(count).to_have_text('0 találat')
    page.locator('#trip-radius').get_by_text('25 km', exact=True).click()
    expect(page.locator('.trip-distance')).to_have_text('kb. 15 km')
    category('')
    category('park')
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
    category('park')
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
