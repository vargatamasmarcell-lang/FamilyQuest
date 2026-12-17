# FamilyQuest V0.7.1

## Közzététel GitHub Pagesen

A tároló **Settings → Pages → Build and deployment → Source** beállítása legyen **GitHub Actions**. A `.github/workflows/familyquest.yml` a `main` módosításakor, hétfőnként 03:00 UTC-kor és kézi indításkor fut. A pull request is lefuttatja az ellenőrzéseket, de csak a `main` ágról lehet publikálni.

A folyamat a Geofabrik magyarországi OpenStreetMap-kivonatából készíti a hét JSON-fájlt. Ellenőrzi a JavaScriptet, az ikonokat, az adatokat és az asztali és mobilos működést. A Pages csomagba csak az alkalmazás fájljai, az adatok és a licencek kerülnek. A generált `data/` könyvtár nem része a Git-tárolónak. Az élő oldal címe https://vargatamasmarcell-lang.github.io/FamilyQuest/

## Magyarország felfedezése

A **Főoldal** kördiagramja azt mutatja, hogy a 19 vármegyéből és Budapestből hány területen jártatok már. A minitérkép a statisztikában használt öt színnel jelöli az egyedi helyek számát. Az országos kártyáról megnyitható a részletes statisztika. A négy színes gomb a teljes napló látogatásait, településeit, terveit és kedvenceit összesíti, így a külföldi helyek és az ismételt látogatások is megmaradnak a számlálókon.

A **Statisztika** menüben az országos áttekintő térképen vagy a ranglistán válassz egy vármegyét vagy Budapestet. Az adatlap az egyedi helyek és a kedvencek számát, a kategóriákat, a helyezést és az utolsó három helyszínt mutatja. A **Térképen** gomb az egész országot mutatja, az adatlapon a kiválasztott területre nagyíthatsz.

A **Vármegyeréteg** a térkép alatti kapcsolóval vagy a jobb felső Magyarország ikonnal érhető el. Liberty, Bright és a tartalék OpenStreetMap esetén is működik. Országos nézetben a jelölők a réteg használata alatt eltűnnek, hogy a kis területekre is rá lehessen koppintani. A 10-es nagyítási szinttől újra megjelennek. Új hely kijelölésekor a réteg átmenetileg kikapcsol.

### Számítás

- A felfedezettség a legalább egy meglátogatott hellyel rendelkező területek aránya a 19 vármegyéből és Budapestből. Egy új terület 5 százalékpontot ér. A rangsor egyedi helyek szerint csökkenő, azonos számnál azonos a helyezés. A 0, 1–2, 3–5, 6–10 és legalább 11 helynek öt külön szín felel meg.
- A számítás a teljes saját gyűjteményt használja, függetlenül a térképszűrőktől. A kézzel rögzített és az adatbázisból mentett látogatások is számítanak. A mintahelyek, tervek és a magyar határon kívüli helyek kimaradnak.
- Az azonosítóval mentett különböző OSM-helyek önállóak. Kézi mentés esetén az adott területen azonos normalizált nevű, legfeljebb 50 méterre lévő helyeket összevonjuk a számításhoz. Ez közelítő egyezés. Az eredeti mentések és fotók változatlanok maradnak. Az ismétlések közül a legutóbbi dátum és bármelyik kedvencjelölés számít.
- A négy jelvény feltétele egy, öt vagy mind a húsz terület meglátogatása, illetve 11 külön hely egyetlen területen. Az állapot a mentésekből újraszámolódik szerkesztés, törlés és visszaállítás után is.

### Határadatok frissítése

A verziózott `geo/counties.geojson` fájl az OpenStreetMap közreműködőinek munkáján alapul, [ODbL 1.0](https://www.openstreetmap.org/copyright) licenccel. A határok a Geofabrik Magyarország-kivonatának 6-os szintű közigazgatási relációiból származnak. A pontok besorolása helyben történik a teljes felbontású határokkal, a belső gyűrűket is figyelembe véve. A határfájl első használatkor töltődik be, majd a service worker gyorsítótárazza. A főoldal látogatások nélkül csak a kis méretű `geo/mini.svg` rajzot igényli. A két fájlt ugyanaz az export állítja elő. Az egyszerűsített határokat csak megjelenítésre használjuk.

A hét kategória heti újragenerálásától függetlenül, a projekt gyökeréből, friss `hungary.osm.pbf` fájllal, `osmium-tool` és GEOS 3.12 vagy újabb verzió mellett frissíthető a határfájl.

```sh
python3 -m pip install osmium 'shapely>=2.1'
osmium tags-filter hungary.osm.pbf r/admin_level=6 -o counties.osm.pbf
python3 scripts/counties.py counties.osm.pbf "$(osmium fileinfo -g header.option.osmosis_replication_timestamp hungary.osm.pbf)"
python3 tests/check.py
python3 tests/browser.py
```

Frissítsd a `geo/LICENSE.txt` dátumát is. Az export ellenőrzi a területek ISO-kódjait és az átfedésmentes határokat. A böngészőteszt mind a 20 területet önálló tesztkoordinátákkal vizsgálja.

## Térkép és stílusok

A térkép bal felső sarkában választhatsz az alapértelmezett **Liberty** és a **Bright** stílus között. A választást a böngésző a `familyquest.mapStyle` kulcsban tárolja. A sötét és világos alkalmazástéma váltása változatlanul hagyja az alaptérképet. A jobb felső gomb teljes képernyőre vált. Ha a böngésző nem támogatja a teljes képernyős módot, a térkép a böngészőablakot tölti ki. Kilépéshez nyomd meg ugyanazt a gombot vagy az Escape billentyűt.

A MapLibre GL JS az [OpenFreeMap](https://openfreemap.org/) vektortérképét rajzolja. A Leaflet kezeli a mozgást, a vezérlőket és a jelölőket. A stílusok címe `https://tiles.openfreemap.org/styles/liberty` és `https://tiles.openfreemap.org/styles/bright`. A térképhez nincs szükség regisztrációra, API-kulcsra vagy fizetős szolgáltatásra.

Ha hiányzik a WebGL, hiba történik, vagy 18 másodperc alatt sem töltődik be a stílus, az alkalmazás a szokásos OpenStreetMap-csempékre vált. Az **OSM** gombbal újra kiválaszthatsz egy stílust. A tartalék térkép is internetkapcsolatot igényel. A váltás érintetlenül hagyja a nézetet, a szűrőket, a mentett adatokat és a korábban választott stílust.

A helyben kiszolgált könyvtárak a következő npm-csomagokból származnak. A licencek a `vendor/` könyvtárban találhatók.

- `leaflet@1.9.4` – a `dist/` mappából a JavaScript, a CSS és az `images/` könyvtár. Frissítéskor ellenőrizd az `index.html` integritásértékeit is.
- `maplibre-gl@5.24.2` – a `dist/maplibre-gl.js` és a `dist/maplibre-gl.css` fájlok.
- `@maplibre/maplibre-gl-leaflet@0.1.4` – a `leaflet-maplibre-gl.js` illesztő.

## FamilyQuest-fiók és Supabase Auth

A térkép vendégként is használható. A fiók az oldal tetején lévő profilgombbal és a **Beállítások** menüből érhető el. A regisztrációhoz e-mail-cím és legalább nyolc karakteres jelszó kell. A megerősítő és a jelszó-visszaállító hivatkozást ugyanabban a böngészőprofilban nyisd meg, ahol a levelet kérted. A PKCE-ellenőrzés ehhez a böngészőhöz köti a kód beváltását.

A bejelentkezési adatokat a Supabase Auth kezeli. Az alkalmazás a munkamenetet a böngészőben, a `familyquest.auth.<projektazonosító>` kulcs alatt őrzi. A kijelentkezés az adott böngésző munkamenetét zárja le. A helyek és a fotók továbbra is közösek ugyanazon böngészőprofilon belül, kijelentkezés után is láthatók. A fiókadatok és a munkamenet nem kerülnek a JSON-mentésbe. Ez a verzió nem szinkronizál eszközök között.

### Beállítás a közzététel előtt

1. A FamilyQuest Supabase-projektben engedélyezd az e-mailes regisztrációt és az e-mail-cím megerősítését. Állítsd a jelszó minimális hosszát legalább nyolc karakterre.
2. Az **Authentication → URL Configuration** alatt a Site URL és az engedélyezett visszatérési cím legyen `https://vargatamasmarcell-lang.github.io/FamilyQuest/`. Helyi próbához külön engedélyezett címként vehető fel a `http://127.0.0.1:3000/`. Kerüld a teljes GitHub Pages tartomány engedélyezését.
3. A `supabase-config.js` fájlban a `projectRef` a projektazonosító, a `publishableKey` az API Keys oldalon elérhető nyilvános, `sb_publishable_` kezdetű kulcs. Üres beállítás esetén az alkalmazás nem kér be jelszót. Adatbázisjelszó, titkos API-kulcs és adminisztrátori kulcs nem kerülhet a kliensbe. Ehhez a verzióhoz nincs szükség saját táblára vagy tárolóra.
4. Az alapértelmezett Supabase levélküldés tesztelésre szolgál, a címzettek és az óránkénti levelek száma korlátozott lehet. Külső felhasználók meghívása előtt ellenőrizd a korlátokat és az SMTP-beállításokat.

A böngészőteszt a Supabase szerver válaszait szimulálja, így nem küld e-mailt. Kiadás előtt ellenőrizd a valódi levél megérkezését, az oldalra történő visszatérést, a bejelentkezést és a kijelentkezést is.

A `vendor/supabase-auth.min.js` az `@supabase/auth-js@2.120.1` AuthClient exportját és a `tslib@2.8.1` szükséges részeit tartalmazza. Újraépítéshez üres munkakönyvtárban futtasd az alábbiakat, majd a csomagok licenceivel együtt másold a kimenetet a `vendor/` könyvtárba.

```sh
npm install --ignore-scripts --save-exact @supabase/auth-js@2.120.1 esbuild@0.28.2
echo "export {AuthClient} from '@supabase/auth-js'" > auth-entry.js
./node_modules/.bin/esbuild auth-entry.js --bundle --platform=browser --target=es2020 --supported:template-literal=false --format=iife --global-name=FamilyQuestAuth --minify --outfile=supabase-auth.min.js
```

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

Az adatbázishoz az `osmium-tool` és a Python `osmium`, `shapely` csomagjai szükségesek. A böngészőteszt Playwrightot és Chrome-ot vagy Chromiumot használ. Ha nincs telepített böngésző, futtasd a `python3 -m playwright install chromium` parancsot a Playwright telepítése után. A teszt a helyi MapLibre és Leaflet könyvtárakkal, tesztstílusokkal és helyi csempeképpel fut. Ellenőrzi a stílusmentést, a teljes képernyőt, a szerverhibát és a WebGL kiesését is.

```sh
python3 -m pip install osmium 'shapely>=2' playwright
node --check app.js
node --check map-ui.js
node --check basemap.js
node --check counties.js
node --check discovery.js
node --check auth.js
node --check supabase-config.js
node --check vendor/supabase-auth.min.js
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
- Az adatforrás az [OpenStreetMap közreműködőinek](https://www.openstreetmap.org/copyright) munkája, ODbL 1.0 licenccel, a [Geofabrik](https://download.geofabrik.de/europe/hungary.html) kivonatából. A kliens a saját statikus JSON-fájljait használja. Az alaptérképet az OpenFreeMap, tartalék módban az OpenStreetMap szolgáltatja. A külső szolgáltatók az IP-címet és a kért erőforrásokat láthatják.
- Az **Új hely** űrlapon kézzel, térképen vagy GPS-szel választhatsz koordinátát. A GPS engedélyt és biztonságos környezetet igényel. A helyhez egy tömörített JPEG-fotó menthető.
- A látogatásokat és fotókat helyben a `familyquest.places.v1`, a témát a `familyquest.theme` kulcs tárolja. A tárhely véges, a böngészőadatok törlése adatvesztést okozhat. A **Beállítások** alatt készíts rendszeresen biztonsági mentést. A visszaállítás megerősítés után lecseréli az adatokat. A JSON-mentés személyes adatokat tartalmazhat, kezeld privát fájlként.
- Androidon a Chrome menüjéből telepítheted az alkalmazást. A service worker az alkalmazás saját felületét gyorsítótárazza. A térképhez és az adatfájlok letöltéséhez internetkapcsolat kell.
