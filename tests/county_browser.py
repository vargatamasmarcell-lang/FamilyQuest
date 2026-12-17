"""Területi besorolás a valódi GeoJSON-mal, a felhasználói mentésektől elszigetelve."""
import json
from playwright.sync_api import expect

# Településközpontok a GeoJSON feliratpontjaitól függetlenül.
SAMPLES = {
    'BA': (46.073, 18.228), 'BE': (46.681, 21.091), 'BK': (46.907, 19.691),
    'BU': (47.497, 19.041), 'BZ': (48.103, 20.786), 'CS': (46.254, 20.148),
    'FE': (47.186, 18.422), 'GS': (47.688, 17.635), 'HB': (47.532, 21.627),
    'HE': (47.903, 20.378), 'JN': (47.175, 20.194), 'KE': (47.586, 18.394),
    'NO': (48.102, 19.803), 'PE': (47.461, 18.958), 'SO': (46.355, 17.791),
    'SZ': (47.955, 21.716), 'TO': (46.349, 18.703), 'VA': (47.230, 16.620),
    'VE': (47.093, 17.912), 'ZA': (46.841, 16.844)
}


def check_counties(browser, url, width, height, mock_map, key):
    mobile = width < 701
    page = browser.new_page(viewport=dict(width=width, height=height), is_mobile=mobile,
                            has_touch=mobile, service_workers='block')
    page.set_default_timeout(10000)
    mock_map(page)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    requests = []
    page.on('request', lambda r: requests.append(r.url))
    page.goto(url)
    expect(page.locator('#journey-percent')).to_have_text('0%')
    expect(page.locator('#journey-areas')).to_have_text('0 / 20 terület')
    page.wait_for_function("document.querySelector('#mini-shape use').getBBox().width > 600")
    assert not any(req.endswith('counties.geojson') for req in requests)
    page.route('**/counties.geojson', lambda r: r.fulfill(status=503, body=''), times=1)
    page.click('#county-stats-link')
    expect(page.locator('#county-status')).to_contain_text('nem érhetők el')
    page.click('#county-status button')
    expect(page.locator('#country-shape path')).to_have_count(20)
    expect(page.locator('#country-total')).to_contain_text('0 / 20')
    expect(page.locator('#county-badges .earned')).to_have_count(0)

    def visit(code, name, **options):
        lat, lng = SAMPLES[code]
        record = dict(id=name, name=name, status='visited', lat=lat, lng=lng, category='museum')
        record.update(options)
        return record

    def load(records):
        raw = json.dumps(records)
        page.evaluate('([k,v])=>localStorage.setItem(k,v)', [key, raw])
        page.reload()
        expect(page.locator('#mini-visits use').first).to_be_attached()
        percent = page.locator('#journey-percent').inner_text()
        areas = page.locator('#journey-areas').inner_text()
        visits = page.locator('#journey-places').inner_text()
        page.click('#journey-open')
        expect(page.locator('#journey')).to_be_hidden()
        expect(page.locator('.country-ring')).to_have_text(percent)
        expect(page.locator('#country-total')).to_contain_text(areas)
        expect(page.locator('#country-total')).to_contain_text(visits)
        expect(page.locator('#county-data')).to_be_visible()
        assert page.evaluate('k=>localStorage.getItem(k)', key) == raw
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')

    def rank(code):
        return page.locator('#county-ranks [data-code=HU-' + code + ']')

    records = [visit('BU', 'Múzeum', id='osm:node:300', city='Pécs'),
               visit('BU', 'Muzeum', lat=47.4971, favorite=True),
               visit('BU', 'Múzeum', id='osm:node:301'),
               visit('PE', 'Budaörs', city='Budapest'), visit('PE', 'Terv', status='planned'),
               visit('BA', 'Minta', demo=True), visit('PE', 'Bécs', lat=48.208, lng=16.373)]
    page.evaluate('([k,v])=>localStorage.setItem(k,v)', [key, json.dumps(records)])
    page.route('**/counties.geojson', lambda r: r.fulfill(status=503, body=''), times=1)
    page.reload()
    expect(page.locator('#journey-places')).to_have_text('Újrapróbálás')
    page.click('#journey-open')
    expect(page.locator('#country-total')).to_contain_text('3 egyedi hely')
    page.locator(('#mobile-nav' if mobile else '#desktop-nav') + ' button').first.click()
    expect(page.locator('#journey-percent')).to_have_text('10%')
    expect(page.locator('#journey-arc')).to_have_attribute('stroke-dasharray','10 100')
    expect(page.locator('#mini-visits use')).to_have_count(2)
    expect(page.locator('.metric strong')).to_have_text(['6', '2', '1', '1'])
    page.click('#journey-open')
    expect(page.locator('#country-total')).to_contain_text('3 egyedi hely')
    expect(page.locator('.country-ring')).to_have_text('10%')
    expect(page.locator('#county-badges .earned')).to_have_count(1)
    expect(rank('BU').locator('strong')).to_have_text('2')
    expect(rank('PE').locator('strong')).to_have_text('1')
    page.click('#open-counties')
    expect(page.locator('.county-polygon')).to_have_count(20)
    expect(page.locator('#county-key span')).to_have_count(5)
    capital = page.locator('.county-polygon[data-code=HU-BU]')
    capital.tap() if mobile else capital.click()
    expect(page.locator('#county-title')).to_have_text('Budapest')
    expect(page.locator('.local-grid strong')).to_have_text(['2', '1', '1'])
    page.locator('.recent-visit').first.click()
    expect(page.locator('#detail-content .detail-row').filter(has_text='Terület')).to_contain_text('Budapest')
    page.click('[data-close=detail]')
    page.click('#pick')
    expect(page.locator('.county-polygon')).to_have_count(0)
    page.click('#pick')
    expect(page.locator('.county-polygon')).to_have_count(20)
    page.click('#county-switch')
    expect(page.locator('.county-polygon')).to_have_count(0)
    expect(page.locator('.cluster').first).to_be_visible()
    # Az összes színfokozat és az azonos pontszámok helyezése.
    records = [visit(code, code + str(i)) for code,n in
               [('BU',11), ('PE',6), ('BE',3), ('BA',1), ('GS',1)] for i in range(n)]
    load(records)
    assert len(set(page.locator('#country-shape path').evaluate_all(
        'paths=>paths.map(p=>p.getAttribute("fill"))'))) == 5
    expect(page.locator('#county-badges .earned')).to_have_count(3)
    expect(rank('BA').locator('.rank-num')).to_have_text('4.')
    expect(rank('GS').locator('.rank-num')).to_have_text('4.')
    page.locator('#country-shape [data-code=HU-PE]').press('Enter')
    expect(page.locator('#county-title')).to_have_text('Pest vármegye')
    page.click('[data-close=county-detail]')
    load([visit(code, code) for code in SAMPLES])
    expect(page.locator('.country-ring')).to_have_text('100%')
    page.click('#more-counties')
    expect(page.locator('.county-row')).to_have_count(20)
    for code in SAMPLES:
        expect(rank(code).locator('strong')).to_have_text('1')
    rank('ZA').click()
    expect(page.locator('#county-local .recent-visit')).to_contain_text('ZA')
    page.click('#county-zoom')
    expect(page.locator('#county-toggle')).to_have_attribute('aria-pressed', 'true')
    assert page.evaluate('map.getBounds().contains([46.841,16.844])')
    assert not errors, errors
    page.close()
    print(width, 'Vármegyék és Budapest OK')
