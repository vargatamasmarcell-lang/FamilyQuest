"""A valódi MapLibre renderelővel, kis helyi stílusokkal és szimulált hálózati hibákkal."""
from playwright.sync_api import expect


def check_styles(browser, url, width, height, mock_tiles):
    mobile = width < 701
    page = browser.new_page(viewport=dict(width=width, height=height), is_mobile=mobile,
                            has_touch=mobile, service_workers='block')
    page.set_default_timeout(12000)
    mock_tiles(page)
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    frame = page.locator('#map-frame')
    menu = page.locator('#map-layer')
    fail = False

    def serve_style(route):
        name = route.request.url.split('/')[-1]
        requests.append(name)
        if fail:
            route.fulfill(status=503, body='unavailable')
        else:
            color = {'liberty': '#dceec7', 'bright': '#ffdfbe'}[name]
            layer = dict(id='base', type='background', paint={'background-color': color})
            route.fulfill(json=dict(version=8, sources={}, layers=[layer]))

    def rendered(style):
        expect(frame).to_have_attribute('data-basemap', style, timeout=16000)
        if style != 'osm':
            expect(page.locator('.maplibregl-canvas')).to_be_visible()
            expect(page.locator('.leaflet-control-attribution')).to_contain_text('OpenFreeMap')

    def switch(style):
        menu.click()
        option = page.locator('[data-style=' + style + ']')
        option.tap() if mobile else option.click()
        expect(menu).to_have_attribute('aria-expanded', 'false')

    page.route('https://tiles.openfreemap.org/styles/*', serve_style)
    page.goto(url)
    rendered('liberty')
    expect(page.locator('.cluster').first).to_be_attached()
    page.click('#county-toggle')
    expect(page.locator('.county-polygon')).to_have_count(20)
    page.click('#theme')
    assert requests == ['liberty']
    assert page.evaluate("getComputedStyle(map.getPane('tilePane')).filter") == 'none'
    switch('bright')
    rendered('bright')
    expect(page.locator('.county-polygon')).to_have_count(20)
    page.click('#county-toggle')
    expect(page.locator('.county-polygon')).to_have_count(0)
    assert page.evaluate("localStorage.getItem('familyquest.mapStyle')") == 'bright'
    page.reload()
    rendered('bright')
    assert requests == ['liberty', 'bright', 'bright']
    page.click('#expand-map')
    page.wait_for_function('map.getSize().x === innerWidth && map.getSize().y === innerHeight')
    zoom = page.evaluate('map.getZoom()')
    page.click('#zoom-in')
    page.wait_for_function('z => map.getZoom() === z+1 && !map._animatingZoom', arg=zoom)
    page.click('#zoom-out')
    page.wait_for_function('z => map.getZoom() === z && !map._animatingZoom', arg=zoom)
    page.click('#expand-map')
    page.wait_for_function('map.getSize().x < innerWidth')
    page.evaluate('void map.setView([47.4979,19.0402], 14, {animate:false})')
    expect(page.locator('.custom-pin .map-icon').first).to_be_attached()
    state = page.evaluate('[map.getCenter(),map.getZoom()]')
    fail = True
    switch('liberty')
    rendered('osm')
    expect(page.locator('.leaflet-tile-loaded').first).to_be_attached()
    assert state == page.evaluate('[map.getCenter(),map.getZoom()]')
    assert page.evaluate("localStorage.getItem('familyquest.mapStyle')") == 'liberty'
    fail = False
    switch('liberty')
    rendered('liberty')
    expect(page.locator('.leaflet-tile')).to_have_count(0)
    page.evaluate("""document.querySelector('.maplibregl-canvas').getContext('webgl2')
        .getExtension('WEBGL_lose_context').loseContext()""")
    rendered('osm')
    expect(page.locator('.custom-pin .map-icon').first).to_be_attached()
    assert not errors, errors
    page.close()
    print(width, 'MapLibre, stílusváltás, teljes képernyő és OSM OK')
