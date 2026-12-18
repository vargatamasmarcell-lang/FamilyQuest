"""Csak kérésre töltött előrejelzés és hálózati hibák."""
import json
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import expect


def check_weather(browser, url, width, height, mock_map, key, live=False):
    page = browser.new_page(viewport=dict(width=width, height=height),
                            is_mobile=width < 701, has_touch=width < 701,
                            service_workers='block', ignore_https_errors=live)
    page.set_default_timeout(12000)
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    mock_map(page)
    sample = json.dumps([dict(id='weather-test', name='Duna-part', city='Budapest',
                              lat=47.498123, lng=19.048765, category='city',
                              status='visited', notes='Saját jegyzet')])
    page.add_init_script('localStorage.setItem(' + json.dumps(key) + ',' + json.dumps(sample) + ')')
    def weather(route):
        requests.append(route.request)
        if live:
            return route.continue_()
        if len(requests) == 1:
            return route.fulfill(status=503, body='')
        route.fulfill(json=dict(
            current=dict(temperature_2m=21.4, is_day=1, weather_code=2,
                         wind_speed_10m=15, time='2026-07-12T13:00'),
            daily=dict(time=[f'2026-07-{d}' for d in range(12, 19)],
                       weather_code=[0, 3, 45, 80, 71, 95, 2],
                       temperature_2m_min=[10]*7, temperature_2m_max=[25]*7,
                       precipitation_probability_max=[0, 10, 30, 65, 75, None, 100])))
    page.route('https://api.open-meteo.com/**', weather)
    page.goto(url)
    if width > 700:
        page.click('#theme')
    page.locator('#places .place').first.click()
    entry = page.locator('#detail .weather-open')
    expect(entry).to_be_visible()
    assert not requests
    entry.click()
    if not live:
        page.locator('#weather-body button').click()
    expect(page.locator('.forecast-day')).to_have_count(7, timeout=16000)
    query = parse_qs(urlparse(requests[-1].url).query)
    assert query['latitude'] == ['47.50'] and query['longitude'] == ['19.05']
    assert 'referer' not in requests[-1].headers
    assert set(query) == {'latitude', 'longitude', 'current', 'daily', 'timezone', 'forecast_days'}
    assert page.locator('#weather').evaluate('d=>d.scrollWidth <= d.clientWidth')
    if not live:
        expect(page.locator('.weather-now')).to_contain_text('21°C')
        expect(page.locator('.forecast-day').nth(3)).to_contain_text('65%')
        expect(page.locator('.forecast-day').nth(5)).to_contain_text('Zivatar')
    else:
        page.locator('#weather').screenshot(path=f'../work/w93/weather-{width}.png')
        print(page.locator('.weather-now').inner_text())
    page.click('[data-close=weather]')
    expect(page.locator('#detail')).to_be_visible()
    entry.click()
    expect(page.locator('.forecast-day')).to_have_count(7)
    assert len(requests) == (1 if live else 2)
    assert page.evaluate('k=>localStorage.getItem(k)',key) == sample
    assert not errors, errors
    page.close()
    print(width, 'Időjárás OK')
