# FamilyQuest V0.3

## Közzététel GitHub Pagesen

A tároló **Settings → Pages → Build and deployment → Source** beállítása legyen **GitHub Actions**. A `.github/workflows/familyquest.yml` a `main` módosításakor, hétfőnként 03:00 UTC-kor és kézi indításkor fut. A pull request is lefuttatja az ellenőrzéseket, de csak a `main` ágról lehet publikálni.

A folyamat a Geofabrik magyarországi OpenStreetMap-kivonatából készíti a hét JSON-fájlt. Ellenőrzi a JavaScriptet, az ikonokat, az adatokat és az asztali és mobilos működést. A Pages csomagba csak az alkalmazás fájljai, az adatok és a licencek kerülnek. A generált `data/` könyvtár nem része a Git-tárolónak. Az élő oldal címe https://vargatamasmarcell-lang.github.io/FamilyQuest/

## Helyi futtatás

A projekt gyökeréből, telepített Python 3 és curl mellett az élő adatfájlokkal is tesztelhetsz.

```sh
mkdir -p data
for name in zoo.json castle.json food.json park.json play.json water.json museum.json LICENSE.txt
do
  curl -fL "https://vargatamasmarcell-lang.github.io/FamilyQuest/data/$name" -o "data/$name"
done
python3 tests/check.py data
python3 -m http.server 3000 --bind 127.0.0.1
```

Nyisd meg a http://127.0.0.1:3000/ címet. A helyi és az élő változat külön böngészőtárhelyet használ.

### Újragenerálás és ellenőrzés

Az adatbázishoz az `osmium-tool` és a Python `osmium`, `shapely` csomagjai szükségesek. A böngészőteszt Playwrightot és Chrome-ot vagy Chromiumot használ. Ha nincs telepített böngésző, futtasd a `python3 -m playwright install chromium` parancsot a Playwright telepítése után. A teszt a Leafletet az unpkg-ről tölti le, a térképcsempéket helyi tesztképpel helyettesíti.

```sh
python3 -m pip install osmium shapely playwright
node --check app.js
node --check sw.js
python3 tests/check.py
curl -fL --retry 3 https://download.geofabrik.de/europe/hungary-latest.osm.pbf -o hungary.osm.pbf
sh scripts/filter.sh hungary.osm.pbf places.osm.pbf
python3 scripts/generate.py places.osm.pbf data
python3 tests/check.py data
python3 tests/browser.py
```

Az `osmium` alapból nem ír felül meglévő köztes fájlt. Újabb futtatásnál válassz új kimeneti fájlnevet mindkét parancsban.

## Használat és adatvédelem

- A helyfelfedező egyszerre egy kategóriát tölt be. Az éttermekhez és a játszóterekhez nagyíts legalább a 12-es szintre. Mozgatás után a **Helyek betöltése** gombbal kérheted az új térképkivágás találatait. A böngésző egy órán át újra felhasználhatja a memóriában lévő kategóriaadatokat.
- A fejléc keresője a mentett és a már betöltött helyek között szűr. A település csak akkor szerepel, ha az adatforrás tartalmazza. A szürke pontok adatlapjáról bakancslistára teheted vagy meglátogatottként mentheted a helyeket.
- Az adatforrás az [OpenStreetMap közreműködőinek](https://www.openstreetmap.org/copyright) munkája, ODbL 1.0 licenccel, a [Geofabrik](https://download.geofabrik.de/europe/hungary.html) kivonatából. A kliens a saját statikus JSON-fájljait használja. A Leaflet 1.9.4 az unpkg-ről, a térképcsempék az OpenStreetMapről érkeznek. A külső szolgáltatók az IP-címet és a kért erőforrásokat láthatják.
- Az **Új hely** űrlapon kézzel, térképen vagy GPS-szel választhatsz koordinátát. A GPS engedélyt és biztonságos környezetet igényel. A helyhez egy tömörített JPEG-fotó menthető.
- A látogatásokat és fotókat helyben a `familyquest.places.v1`, a témát a `familyquest.theme` kulcs tárolja. A tárhely véges, a böngészőadatok törlése adatvesztést okozhat. A **Beállítások** alatt készíts rendszeresen biztonsági mentést. A visszaállítás megerősítés után lecseréli az adatokat. A JSON-mentés személyes adatokat tartalmazhat, kezeld privát fájlként.
- Androidon a Chrome menüjéből telepítheted az alkalmazást. A service worker az alkalmazás saját felületét gyorsítótárazza. A térképhez és az adatfájlok letöltéséhez internetkapcsolat kell.
