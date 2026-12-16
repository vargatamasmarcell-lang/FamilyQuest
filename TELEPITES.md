# FamilyQuest V0.4.1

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
python3 -m pip install osmium 'shapely>=2' playwright
node --check app.js
node --check discovery.js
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

- A **Térkép** menü az országos adatbázist és a saját helyeket mutatja. A kategóriagombok egyenként be- és kikapcsolhatók. Az **Összes** megszünteti a kategóriaszűrést. A **Kedvencek** külön szűrő a mentett helyekhez. A **Látható térképterület** mozgatás és nagyítás után újraszámolja a találatokat. A kategóriaadatok egy órán át a memóriában maradhatnak.
- A **Főoldal** és a **Térkép** alapértelmezésben Magyarország összes kategóriáját megjeleníti, üres saját listával is. Az **Összes** gomb az aktuális keresési terület megtartásával kapcsolja vissza az összes kategóriát. A **Csak a mentett helyek** beállítás a saját helyekre szűkíti a találatokat. Az **Élmények** és a **Bakancslista** mindig a saját adatok között keres.
- A keresőben kombinálhatod a hely nevét és a települést, ékezetek nélkül is, például `budapest foldalatti vasuti`. A listában legfeljebb nyolc javaslat látható. Kattintással, koppintással vagy a nyilakkal és az Enterrel nyithatsz adatlapot. Az Escape bezárja a listát. A keresés a böngészőben fut.
- A zöld körben látható szám a közeli helyek darabszáma. Koppintásra a térkép nagyít, az egymásra eső pontoknál listát kínál. A kerek jelölőkről menthetők az új helyek. A mentett helyek csepp alakúak, a tervezettek szaggatott keretet kapnak.
- A **Statisztika** az országos adatokhoz viszonyítja az egyedi meglátogatott helyeket kategóriánként. A számláló az OSM-azonosítót használja. A kézzel felvett helyeket azonos kategória és név mellett a legközelebbi, 100 méteren belüli névvel ellátott helyhez társítja. Ez közelítő egyezés. A tervek és mintahelyek kimaradnak. Az arány az adatbázis frissítésével változhat.
- A generálás az OSM-ben megadott települést használja. Ha ez hiányzik, az egyértelműen azonosítható települést a közigazgatási határokból (`admin_level=8`) számítja ki. A bizonytalan mezők üresen maradnak. A Geofabrik-kivonat határ menti helyeket is tartalmazhat. A korábbi JSON-ok is betölthetők, de kevesebb hely található meg településnévvel.
- A jelölőket a helyben tárolt [Supercluster 8.0.1](https://github.com/mapbox/supercluster) csoportosítja. A Supercluster és a KDBush ISC-licencei a `vendor/` mappában találhatók.
- Az adatforrás az [OpenStreetMap közreműködőinek](https://www.openstreetmap.org/copyright) munkája, ODbL 1.0 licenccel, a [Geofabrik](https://download.geofabrik.de/europe/hungary.html) kivonatából. A kliens a saját statikus JSON-fájljait használja. A Leaflet 1.9.4 az unpkg-ről, a térképcsempék az OpenStreetMapről érkeznek. A külső szolgáltatók az IP-címet és a kért erőforrásokat láthatják.
- Az **Új hely** űrlapon kézzel, térképen vagy GPS-szel választhatsz koordinátát. A GPS engedélyt és biztonságos környezetet igényel. A helyhez egy tömörített JPEG-fotó menthető.
- A látogatásokat és fotókat helyben a `familyquest.places.v1`, a témát a `familyquest.theme` kulcs tárolja. A tárhely véges, a böngészőadatok törlése adatvesztést okozhat. A **Beállítások** alatt készíts rendszeresen biztonsági mentést. A visszaállítás megerősítés után lecseréli az adatokat. A JSON-mentés személyes adatokat tartalmazhat, kezeld privát fájlként.
- Androidon a Chrome menüjéből telepítheted az alkalmazást. A service worker az alkalmazás saját felületét gyorsítótárazza. A térképhez és az adatfájlok letöltéséhez internetkapcsolat kell.
