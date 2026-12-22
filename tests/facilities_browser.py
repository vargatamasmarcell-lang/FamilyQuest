"""OSM-helyadatok és közeli szolgáltatások, személyes adatok mentése nélkül."""
import json
from playwright.sync_api import expect


def check_facilities(browser, url, width, height, mock_map, key):
    mobile = width < 701
    page = browser.new_page(viewport=dict(width=width, height=height),
                            is_mobile=mobile, has_touch=mobile, service_workers='block')
    mock_map(page)
    errors, requests = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    tags = dict(name='Kis múzeum', dog='leashed', toilets='yes', fee='no',
                wheelchair='limited', changing_table='no', parking='customers')
    tags['toilets:wheelchair'] = 'no'
    place = dict(type='node', id=99999999999, lat=47.5, lon=19.05, tags=tags)
    page.route('**/data/museum.json', lambda r:r.fulfill(json={'elements':[place]}))

    def services(route):
        requests.append(route.request.url)
        if len(requests)==1:
            return route.fulfill(status=503, body='')
        route.fulfill(json={
            'parking': [[47.5005,19.05,'way/23',{'fee':'yes'}],
                        [47.501,19.05,'node/24',{'fee':'no'}]],
            'toilets': [[47.499,19.05,'node/35',{}],
                        [47.502,19.05,'node/45',{'changing_table':'yes'}]]
        })

    page.route('**/data/nearby/services.json',services)
    raw = json.dumps([
        dict(id='osm:node:99999999999', name='Saját név', category='other', status='visited',
             lat=47.5, lng=19.05, notes='Emlék'),
        dict(id='manual', name='Kézi hely', category='other', status='visited', lat=47.504, lng=19.07)])
    page.add_init_script('localStorage.setItem('+json.dumps(key)+','+json.dumps(raw)+')')
    page.goto(url)
    if not mobile:
        page.click('#theme')
    page.locator('#places .place').filter(has_text='Saját név').click()
    assert not requests
    page.click('#detail .facility-open')
    expect(page.locator('#facility-title')).to_have_text('Saját név')
    expect(page.locator('.facility-row dd:first-of-type')).to_have_text([
        'Csak vendégeknek', 'Van', 'Nincs',
        'Részben', 'Csak pórázon', 'Ingyenes'])
    expect(page.locator('#facility-site')).to_contain_text('Akadálymentes mosdó · Nem')
    page.click('#facility-nearby button')
    nearby = page.locator('.facility-result')
    expect(nearby).to_have_count(3)
    expect(nearby.first).to_contain_text('Fizetős')
    expect(nearby.first).to_have_attribute('href','https://www.openstreetmap.org/way/23')
    expect(nearby.last).to_contain_text('pelenkázóval')
    assert page.locator('#facilities').evaluate('d=>d.scrollWidth<=d.clientWidth')
    page.click('[data-close=facilities]')
    expect(page.locator('#detail')).to_be_visible()
    page.click('[data-close=detail]')
    page.locator('#places .place').filter(has_text='Kézi hely').click()
    page.click('#detail .facility-open')
    expect(page.locator('#facility-site')).to_contain_text('nincs azonosított')
    expect(page.locator('#facility-nearby')).to_contain_text('Nincs jelölt')
    assert requests == [url+'data/nearby/services.json']*2
    assert page.evaluate('k=>localStorage.getItem(k)',key)==raw
    assert not errors,errors
    page.close()
    print(width, 'Helyszíni tudnivalók OK')


def check_family_filters(browser, url, width, height, mock_map, key):
    mobile = width < 701
    page = browser.new_page(viewport=dict(width=width, height=height),
                            is_mobile=mobile, has_touch=mobile, service_workers='block')
    mock_map(page)
    errors, requests = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    tags = [
        dict(name='Kis múzeum', fee='no', dog='leashed', wheelchair='yes', changing_table='yes'),
        {'name':'Kert', 'fee':'no', 'dog':'yes', 'dog:conditional':'no @ (Mo)', 'wheelchair':'limited'},
        dict(name='Torony', diaper='yes'),
        {'name':'Kastély', 'fee':'no', 'fee:conditional':'yes @ (Sa)', 'dog':'yes',
         'parking':'customers', 'toilets':'yes'}
    ]
    museums = [dict(type='node', id=99999999991+i, lat=lat, lon=19.05, tags=t, city='Mintahely')
               for i,(lat,t) in enumerate(zip([47.5, 47.501, 47.505, 47.52], tags))]
    page.route('**/data/museum.json', lambda r:r.fulfill(json={'elements':museums}))
    page.context.route('**/data/roads.bin', lambda r:r.fulfill(status=503, body=''))

    def services(route):
        requests.append(route.request.url)
        if len(requests)==1:
            return route.fulfill(status=503, body='')
        route.fulfill(json={'parking':[[47.5,19.05,'way/23',{}]],
                            'toilets':[[47.5,19.05,'node/35',{'changing_table':'yes'}]]})

    page.route('**/data/nearby/services.json', services)
    raw = json.dumps([
        dict(id='osm:node:99999999991', name='Saját név', category='museum', status='planned',
             lat=47.5, lng=19.05, notes='Emlék'),
        dict(id='manual', name='Saját hely', category='other', status='visited', lat=47.501, lng=19.05)])
    page.add_init_script('localStorage.setItem('+json.dumps(key)+','+json.dumps(raw)+')')
    page.goto(url)
    page.click('#filters [data-key=museum]')
    page.click('#map-family summary')
    count = page.locator('#map-family .family-footer strong')
    expect(count).to_have_text('4 találat')

    def toggle(name, n):
        page.click(f'#map-family [data-filter={name}]')
        expect(count).to_have_text(f'{n} találat')
        expect(page.locator('#result-info')).to_contain_text(f'{n} hely')

    toggle('free', 2)
    toggle('dog', 1)
    toggle('dog', 2)
    toggle('access', 1)
    assert not requests
    page.click('#map-family [data-filter=parking]')
    expect(count).to_be_empty()
    page.click('#map-family + .family-status button')
    expect(count).to_have_text('1 találat')
    page.click('#map-family .family-clear')
    expect(count).to_have_text('4 találat')
    toggle('parking', 3)
    toggle('toilets', 3)
    toggle('baby', 1)
    expect(page.locator('#map-family .family-badge')).to_have_text('3')
    assert page.locator('#map-family').evaluate('d=>d.scrollWidth<=d.clientWidth')
    page.click('#filters [data-key=museum]')
    page.select_option('#scope', 'saved')
    expect(count).to_have_text('1 találat')
    toggle('baby', 2)
    toggle('free', 1)

    page.click('#adventure-open')
    page.fill('#trip-input','Mintahely')
    page.press('#trip-input','Enter')
    page.click('#trip-air')
    page.click('#trip-summary')
    page.click('#trip-category [data-key=museum]')
    page.click('#trip-family summary')
    trip = page.locator('#trip-count')
    expect(trip).to_have_text('4 találat')
    page.click('#trip-family [data-filter=baby]')
    expect(trip).to_have_text('2 találat')
    page.click('#trip-family [data-filter=toilets]')
    expect(trip).to_have_text('1 találat')
    expect(page.locator('.trip-title')).to_contain_text('Kis múzeum')
    page.click('#trip-family .family-clear')
    expect(trip).to_have_text('4 találat')
    expect(count).to_have_text('1 találat')
    assert len(requests)==2
    assert page.evaluate('k=>localStorage.getItem(k)',key)==raw
    assert not errors,errors
    page.close()
    print(width, 'Családbarát szűrők OK')
