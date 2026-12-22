"""Napi terv a mentett és a Geofabrikból származó helyekkel."""
import json
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import expect


def check_planner(browser, url, width, height, mock_map, key, shots=None):
    mobile = width < 701
    page = browser.new_page(viewport=dict(width=width,height=height), is_mobile=mobile,
                            has_touch=mobile, service_workers='block')
    page.set_default_timeout(12000)
    mock_map(page)
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: requests.append(r.url))
    plan_key = 'familyquest.dayplan.v1'
    data = json.dumps([
        dict(id='start',name='Első megálló',lat=47.494,lng=19.059,city='Budapest',
             status='visited',category='city',notes='Maradjon privát'),
        dict(id='next',name='Második megálló',lat=47.668,lng=19.075,city='Szentendre',
             status='planned',category='museum'),
        dict(id='far',name='Távoli megálló',lat=47.532,lng=21.627,city='Debrecen',
             status='planned',category='zoo')])
    page.add_init_script('localStorage.setItem(' + json.dumps(key) + ',' + json.dumps(data) + ')')
    page.goto(url)
    if not mobile:
        page.click('#theme')
    page.locator('#places .place').first.click()
    page.click('#detail .plan-add')
    expect(page.locator('#detail .plan-add')).to_contain_text('Tervben')
    page.click('#detail .plan-add')
    stops = page.locator('.plan-stop')
    expect(stops).to_have_count(1)
    page.click('#plan-bucket')
    page.locator('.plan-option').filter(has_text='Második megálló').click()
    expect(stops).to_have_count(2)
    total = page.locator('#plan-total')
    expect(total).to_contain_text('km', timeout=20000)
    assert 18 < float(total.inner_text().split()[-2].replace(',','.')) < 32
    page.fill('#plan-date','2030-07-14')
    page.locator('.plan-controls input').first.fill('09:30')
    page.locator('.plan-controls input').last.fill('11:30')
    page.check('#plan-round')
    expect(page.locator('.plan-leg')).to_have_count(2)
    expect(page.locator('.plan-leg').last).to_contain_text('Vissza')
    assert page.locator('#planner').evaluate('d=>d.scrollWidth <= d.clientWidth')
    if shots:
        page.locator('#planner').screenshot(path=f'{shots}/plan-{width}.png')
    dest = parse_qs(urlparse(page.locator('#plan-routes a').get_attribute('href')).query)
    assert dest['origin'] == dest['destination'] == ['47.494,19.059']
    assert dest['waypoints'] == ['47.668,19.075']
    page.locator('[aria-label^="Feljebb"]').last.click()
    expect(stops.first).to_contain_text('Második')
    expect(page.locator('#plan-warning')).to_be_visible()
    page.locator('[aria-label^="Lejjebb"]').first.click()
    expect(page.locator('#plan-warning')).to_be_hidden()
    page.uncheck('#plan-round')
    page.fill('#plan-search','tavoli megallo')
    page.locator('.plan-option').first.click()
    expect(stops).to_have_count(3)
    expect(stops.last.locator('.plan-leg')).to_contain_text('km',timeout=20000)
    assert float(stops.last.locator('.plan-leg').inner_text().split(' · ')[0].split()[-2].replace(',','.')) > 100
    expect(page.locator('#plan-time')).to_contain_text('perc')
    expect(page.locator('#plan-fallback')).to_be_empty()
    page.click('.plan-settings summary')
    page.fill('#plan-usage','8.5')
    page.fill('#plan-price','650')
    assert int(''.join(page.inner_text('#plan-cost').split()[:-1])) > 9000
    page.select_option('#plan-home','start')
    expect(page.locator('.plan-leg').last).to_contain_text('Haza',timeout=20000)
    assert not page.is_checked('#plan-round')
    page.click('.plan-settings summary')
    page.click('#plan-view')
    expect(page.locator('#plan-map .plan-marker')).to_have_count(3)
    expect(page.locator('#plan-map .leaflet-overlay-pane path')).to_have_count(6)
    assert page.locator('#planner').evaluate('d=>d.scrollWidth <= d.clientWidth')
    if shots:
        page.locator('#planner').screenshot(path=f'{shots}/route-{width}.png')
    page.click('#plan-view')
    page.click('.plan-settings summary')
    page.select_option('#plan-home','')
    page.click('.plan-settings summary')
    page.locator('[aria-label^="Feljebb"]').last.click()
    expect(stops.nth(1)).to_contain_text('Távoli')
    page.click('#plan-optimise')
    expect(page.locator('#plan-order .primary')).to_be_visible(timeout=30000)
    expect(stops.nth(1)).to_contain_text('Távoli')
    page.click('#plan-order .primary')
    expect(stops.last).to_contain_text('Távoli')
    expect(stops.nth(1).locator('input')).to_have_value('11:30')
    page.locator('[aria-label^="Eltávolítás"]').last.click()
    page.fill('#plan-search','budapest')
    page.locator('.plan-option').first.click()
    expect(stops).to_have_count(3)
    assert 'Maradjon privát' not in page.evaluate('k=>localStorage.getItem(k)',plan_key)
    page.reload()
    page.click('#plan-open')
    expect(stops).to_have_count(3)
    expect(page.locator('#plan-date')).to_have_value('2030-07-14')
    expect(page.locator('#plan-usage')).to_have_value('8.5')
    expect(page.locator('#plan-price')).to_have_value('650')
    expect(page.locator('.plan-controls input').first).to_have_value('09:30')
    assert not any('open-meteo' in r or 'google.com/maps/dir/' in r for r in requests)
    page.once('dialog',lambda d:d.accept())
    page.click('#plan-reset')
    expect(stops).to_have_count(0)
    assert page.evaluate('k=>localStorage.getItem(k)',key) == data
    page.click('[data-close=planner]')
    page.click('#adventure-open')
    page.fill('#trip-input','Budapest')
    page.press('#trip-input','Enter')
    cards = page.locator('.trip-card')
    expect(cards).to_have_count(8, timeout=22000)
    for i in range(6):
        cards.nth(i).locator('.plan-add').click()
    page.click('#trip-plan')
    expect(stops).to_have_count(6)
    expect(page.locator('#plan-routes a')).to_have_count(2)
    urls = page.locator('#plan-routes a').evaluate_all('links=>links.map(a=>a.href)')
    sections = [parse_qs(urlparse(u).query) for u in urls]
    assert len(sections[0]['waypoints'][0].split('|')) == 3
    assert sections[1]['origin'] == sections[0]['destination']
    expect(total).to_contain_text('Kb.', timeout=22000)
    page.click('[data-close=planner]')
    expect(page.locator('#adventure')).to_be_visible()
    assert not errors,errors
    page.close()
    print(width, 'Napi terv OK')
