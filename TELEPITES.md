# FamilyQuest V0.9.8

## Közzététel GitHub Pagesen

A tároló **Settings → Pages → Build and deployment → Source** beállítása legyen **GitHub Actions**. A `.github/workflows/familyquest.yml` a `main` módosításakor, hétfőnként 03:00 UTC-kor és kézi indításkor fut. A pull request is lefuttatja az ellenőrzéseket, de csak a `main` ágról lehet publikálni.

A folyamat a Geofabrik magyarországi OpenStreetMap-kivonatából készíti a hét JSON-fájlt és a közúti távolságokhoz használt `data/roads.bin` fájlt. Ellenőrzi a JavaScriptet, az ikonokat, az adatokat és az asztali és mobilos működést. A Pages csomagba csak az alkalmazás fájljai, az adatok és a licencek kerülnek. A generált `data/` könyvtár nem része a Git-tárolónak. Az élő oldal címe https://vargatamasmarcell-lang.github.io/FamilyQuest/

## Helyadatlap a térképen

A jelölőre vagy keresési találatra kattintva széles képernyőn a térkép mellett jelennek meg az adatok. A bezárógomb, az Escape vagy a térkép üres részére kattintás visszahozza a korábbi nézetet. Kisebb képernyőn az adatlap alulról nyílik meg, teljes képernyőn a rendelkezésre álló helyhez igazodik. A mentett helyek részletes adatlapja a **Részletek** gombbal érhető el. Az útvonaltervezés, az időjárás és a napi terv a jelölőről közvetlenül elérhető.

## Családbarát szűrők

A térképen és a Kalandkeresőben külön választhatók ki a feltételek. Minden kijelölt feltételnek teljesülnie kell a többi keresési beállítással együtt. Ha egy szükséges adat hiányzik, a hely kimarad a találatokból. A **Szűrők törlése** csak az adott panel hat feltételét állítja alaphelyzetbe. A beállítások az oldal újratöltéséig maradnak meg.

- **Ingyenes belépés** esetén az OpenStreetMap kifejezetten díjmentes belépést jelöl, feltételes díjszabás nélkül.
- A **Kutyabarát** találatok közé a pórázzal vagy csak kültéren látogatható helyek is bekerülnek. A korlátozások a helyszíni tudnivalóknál ellenőrizhetők.
- Az **Akadálymentes** szűrő a kerekesszékkel elérhetőként jelölt helyeket mutatja. A részlegesen hozzáférhető helyek kimaradnak.
- A **Pelenkázó** a helyszínen jelölt pelenkázót keresi.
- A **Parkoló** és a **Mosdó** külön kapcsolható. A helyszín saját szolgáltatása mellett a legfeljebb 300 méter légvonalbeli távolságra lévő létesítmény is megfelel. A szolgáltatás lehet fizetős vagy vendégeknek fenntartott. Ha a közeli adatok letöltése sikertelen, újra lehet próbálni, vagy ezek a szűrők kikapcsolhatók.

## Helyszíni tudnivalók

A térképes adatlapon, a Kalandkeresőben, a mentett élményeknél és a napi terv megállóinál a **Helyszíni tudnivalók** gomb mutatja a helyszínhez tartozó OSM-adatokat. Itt ellenőrizhető a parkolás, a mosdó, a pelenkázó, a kerekesszékes hozzáférés, a kutyák beengedése és a belépődíj. A „Nincs adat” azt jelenti, hogy az adott információ hiányzik vagy nem értelmezhető. A díjak és a hozzáférés időközben változhatnak.

Az **A közelben** rész a legközelebbi jelölt parkolót, mosdót és pelenkázós mosdót keresi a helyszín térképpontjától legfeljebb 300 méterre, légvonalban. A találat megnyitja az adott objektum OpenStreetMap-adatlapját. Az ismert magán- és vendégparkolókat kiszűrjük. A közeli létesítmények elérhetősége, bejárata és a tényleges gyalogút a helyszínen ellenőrizendő.

A hét kategória mellett a Geofabrik-kivonatból külön `data/nearby/services.json` fájl készül. A böngésző ezt az első helyszíni adatlap megnyitásakor vagy a Parkoló, illetve a Mosdó szűrő első használatakor tölti be. A közelség számítása helyben történik, a kérésben nincsenek személyes koordináták. A korábbi OSM-mentéseket azonosító alapján kapcsoljuk a friss adatokhoz. Kézzel felvett helyeken is működik a közeli keresés. A napló és a napi terv tárolási formátuma változatlan.

## Egynapos kirándulás

Az **Egynapos kirándulás** a Főoldalról, a Térképről és a Bakancslistáról nyitható meg. A Kalandkeresőben a **Napi terv megnyitása** gomb vezet hozzá. Dátumot választhatsz, helyszíneket kereshetsz név és település szerint, vagy válogathatsz a bakancslistáról. A **Napi tervhez** gomb a találatoknál, a mentett helyeknél és a térképes adatlapokon közvetlenül hozzáadja a helyet.

Az első megálló az indulási pont. A sorrend a nyilakkal állítható, az időpont megadása opcionális. A terv az egyes útszakaszok becsült autós távolságát és az össztávot mutatja, igény szerint az első megállóhoz való visszaúttal együtt. Ismeretlen szakasz esetén az össztáv helyett figyelmeztetés jelenik meg. A Google Maps útvonal csak az adott hivatkozás megnyitásakor adja át a megállók koordinátáit. A mobilos korlát miatt legfeljebb három köztes pont jut egy hivatkozásba.

A **Rövidebb sorrend** megőrzi az indulási pontot, és a kiszámított közúti távolságok alapján javasol bejárást. Az egyirányú utakat és a kiválasztott visszautat is figyelembe veszi. 3–13 megállónál a legrövidebb sorrendet számolja ki. 14–40 megállónál közelítő módszerrel keres javítást. Ennél hosszabb listán a kézi rendezés használható. A javaslatot külön el kell fogadni. A megadott időpontok a helyszínhez kötve maradnak, az algoritmus nem optimalizál időablakokra.

Az **Autó és hazautazás** alatt add meg az átlagfogyasztást és a literenkénti árat. A 7 l/100 km és 600 Ft/l szerkeszthető példaérték. A becslés a teljes távolságból számolja az üzemanyagot és annak költségét. Az útdíj és a parkolás nincs benne. A vezetési időt az útszakasz típusa és az ismert sebességkorlát alapján becsüljük. Az úthálózattal együtt készülő `data/speeds.bin` hiányában az alkalmazás jelzett 45 km/h átlaggal számol. A becslés nem tartalmaz élő forgalmi adatot vagy pihenőidőt.

A hazaút végpontja lehet egy mentett hely, megálló vagy a főtérkép aktuális közepe. Ehhez előbb igazítsd középre a kívánt pontot, majd válaszd ki **A térkép jelenlegi közepe** lehetőséget. A böngésző a tervvel együtt helyben menti a végpontot. A hazautat minden módosításkor újraszámoljuk. Külön hazautazás és az első ponthoz visszatérő körút közül egyszerre egy használható.

Az **Útvonal a térképen** gomb a számításban szereplő útszakaszok egyszerűsített vonalát mutatja számozott megállókkal. A szaggatott vonal a visszaút. A térképcsempéket az OpenStreetMap szolgáltatja. A megállók közúti csatlakozásáig tartó gyalogút kimarad. Ha bármelyik szakasz ismeretlen, az alkalmazás nem ad félrevezető összesítést.

Egy szerkeszthető napi terv tárolódik a böngészőben, a `familyquest.dayplan.v1` kulcson, az élményektől és a bakancslistától függetlenül. A terv a hozzáadáskori helyadatokat őrzi meg fotó és naplóbejegyzés nélkül. A terv nem része az élmények JSON-mentésének vagy a felhőszinkronnak. Törlése nem módosítja az élményeket.

## Időjárás a célpontnál

A Kalandkereső találatain, a mentett helyek adatlapján és a térképes helyszíneken az **Időjárás** gombbal kérhető le az aktuális hőmérséklet, szél és a hétnapos előrejelzés. A csapadék százalékos értéke az adott napon várható legnagyobb óránkénti valószínűség. Az időpontok magyar idő szerint jelennek meg.

Csak gombnyomásra indul kérés a [nyílt Open-Meteo szolgáltatáshoz](https://open-meteo.com/en/terms) a célpont két tizedesre kerekített koordinátáival. Nem küldjük az indulási pontot, a hely nevét, a fotókat vagy a jegyzeteket. A válasz 15 percig a memóriában marad. Az előrejelzés [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) licencű. A kulcs nélküli hozzáférés nem kereskedelmi használatra ingyenes.

## Kalandkereső

A **Főoldal** és a **Térkép** nézetben koppints a **Hova menjünk ma?** gombra. A keresés a térkép közepéről indul, alapból legfeljebb 25 km-es autóútra. Az 5, 10, 25, 50 és 100 km-es határok, a sorrend és a véletlen ajánlás is a becsült legrövidebb autóutat használják. A kategóriaszűrő független a térkép szűrőitől.

A **Minden kategória** alatt egyszerre több kategóriát jelölhetsz ki. Az **Összes** törli a kategóriaszűrést. A **Csak új helyek** elrejti a már meglátogatott célokat, a bakancslistára vett helyeket megtartja. A beltéri és kültéri szűrők az OSM helyszínadatait használják. A kategóriából kikövetkeztetett besorolás „becsült” jelölést kap, az ismeretlen besorolású helyek a szűrés nélküli listán elérhetők.

A **Most nyitva** a budapesti idő szerinti heti nyitvatartást ellenőrzi. Kezeli a 24/7 jelölést, a napokat, a naptartományokat, a több időszakot és az éjfélen átnyúló nyitvatartást. Ismeretlen, ünnepi és szezonális szabályoknál kihagyja a helyet. Indulás előtt érdemes ellenőrizni a nyitvatartást az üzemeltetőnél is.

Az **Időjáráshoz illő tipp** a szűrt, még nem látogatott, ismert adatok szerint nem zárt helyek közül választ. A legközelebbi kültéri programot akkor javasolja, ha az aktuális égkép derült vagy felhős, a hőmérséklet legalább 5 és 32 °C alatti, a szél 40 km/h alatti és a mai csapadékesély 50% alatti. Egyébként beltéri programot keres. Az Open-Meteo kérésenként legfeljebb két célpont két tizedesre kerekített koordinátáit kapja meg. A tipp nem időjárási riasztás.

A Kalandkereső megnyitáskor betölti a tömörített magyarországi úthálózatot (kb. 5 MB). A `routing.js` háttérben, a böngészőben futtatja a Dijkstra-algoritmust az összes célhoz. Az útszakaszok hosszával számol, az egyirányú utcákat és körforgalmakat is figyelembe veszi. Az indulási koordinátákat nem küldi útvonaltervező szolgáltatónak. Ha az úthálózat nem töltődik be, az újrapróbálás mellett külön választható a légvonalbeli keresés.

A becslés a pontokhoz legközelebbi, legfeljebb 1,5 km-re lévő, autóval megközelíthető útszakaszok között értendő. A gyalogos szakasz kimarad. Az autópálya és a felhajtó nem lehet érkezési pont. A hálózat nem tartalmazza a kompokat és a külföldi kerülőket, és a számítás nem kezeli az élő lezárásokat, a kanyarodási és időszakos korlátozásokat. A parkoló helye eltérhet. A nem elérhető helyszíneket az autós lista kihagyja, a térképen továbbra is szerepelnek. Indulás előtt ellenőrizd az útvonalat a navigációban.

A **Saját helyem** gomb egyszer kér helyzetet a böngészőtől. A Kalandkereső ezt csak helyben, az ablak bezárásáig használja. Engedély nélkül is kereshetsz a térkép közepéről vagy településnévvel, akár ékezet nélkül. A települések becsült középpontját a betöltött helyszínek szélességi és hosszúsági koordinátáinak mediánja adja. A hét helyi JSON-fájl és a letöltési gyorsítótár közös a térképpel. Hiányzó kategória esetén a lista és a településbecslés hiányos lehet, a letöltés újrapróbálható.

A **Lepj meg!** a szűrőknek megfelelő, még meg nem látogatott helyek közül választ, beleértve a tervezetteket is. A mentett helyeket az alkalmazás OSM-azonosítóval vagy kézi felvitelnél azonos kategória és név alapján, 100 méteren belül párosítja. A hely nevére koppintva megnyílik a térképes adatlap. A **Bakancslistára** egyből elmenti a helyet. A **Google Maps** és a **Waze** külső hivatkozásai csak a cél koordinátáit adják át megnyitáskor. A funkcióhoz nincs szükség API-kulcsra.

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

### Privát felhőmentés

- A bejelentkezés önmagában nem tölt fel élményeket. A **Beállítások → Felhőmentés** részen eszközönként kapcsolhatod be a fiókos naplót. Ha az első eszközön már vannak helyeid, jelöld be az átmásolást a bekapcsolás előtt. A második eszközön ugyanezzel a FamilyQuest-fiókkal jelentkezz be. A jelölőnégyzetet csak akkor használd, ha annak az eszköznek a saját vendéghelyeit is hozzá akarod adni.
- A helyek, a bakancslista, a kedvencek, a jegyzetek és a tömörített JPEG-képek a fiókhoz tartoznak. A téma, az alaptérkép és a mintahelyek eszközönként külön maradnak. A régi vendégnapló változatlanul megmarad. Az átmásolás nem tartja folyamatosan azonos állapotban a vendég- és a fiókos naplót.
- A mentés először a böngésző IndexedDB-tárhelyére kerül. A szinkronizálás mentés, újracsatlakozás, előtérbe hozás és megnyitott alkalmazás mellett nagyjából percenként fut. Kézzel a **Szinkronizálás most** gombbal indítható. Szerkesztés alatt a letöltött változások alkalmazása várakozik. Bezárt alkalmazásban nincs háttérküldés. Az offline munkához előbb online nyisd meg a naplót az adott eszközön.
- Az azonosító alapján különböző helyeket az alkalmazás összefésüli. Ha két eszköz ugyanazt a helyet egymástól függetlenül módosította, a helyi változat „(másolat)” néven marad meg. Törlés és párhuzamos szerkesztés esetén a szerkesztett változat marad meg. Egyébként a törlés és a JSON-visszaállítás a többi eszközre is átterjed. Készíts külön biztonsági mentést is, mert a szinkronizálás nem tart meg korábbi verziókat.
- Kijelentkezéskor a vendégnapló jelenik meg. A fiókos másolat a `familyquest.journals` IndexedDB-ben marad projektenként és felhasználónként elkülönítve. A **Vissza a helyi naplóhoz** megállítja a szinkronizálást az adott böngészőben. A még függő változások a következő bekapcsoláskor folytatódnak. Megosztott gépen használj külön böngészőprofilt. A böngészőadatok törlése a helyi módosításokat és vendéghelyeket is eltávolítja.
- A Supabase Auth munkamenet kulcsa `familyquest.auth.<projektazonosító>`. A JSON-mentés kizárólag az aktuális naplót tartalmazza. A Supabase PostgreSQL a fotókat a helyekkel együtt, ugyanabban a jogosultságokkal védett sorban tárolja. Nincsenek nyilvános fotócímek. A hozzáférést soronkénti jogosultságkezelés (RLS) védi. A rendszergazda számára a tartalom olvasható.
- Változáskor a teljes naplót küldjük, változatlan verziónál csak rövid ellenőrzés történik. A kliens 11 MiB feletti kérést helyben tart, az adatbázis soronként 12 MiB-ra korlátozza a JSON-t. A szolgáltató ennél kisebb korlátot is alkalmazhat. A hibaüzenetet követően készíts JSON-mentést és csökkentsd a fotók számát.

### Személyes profil (V0.9.9)

A regisztrációkor megadható a megjelenített név és opcionálisan a család neve. Ezek az Auth felhasználó `user_metadata` mezőiben tárolódnak; nem adnak hozzáférést más fiókhoz. A név, a családnév és a névkezdőbetűs avatar a profilpanelben látható, az első két adat szerkeszthető. A főoldal üdvözlése bejelentkezve a család nevét (ennek hiányában a megjelenített nevet) használja. A kijelentkezés után visszaáll a vendégnézet.

A meglévő fiókoknál a profilnév utólag beállítható. A megosztott családi név nem jelent családtagok közötti automatikus adathozzáférést. A szinkronizálás továbbra is a fiók azonosítója szerint történik, bekapcsoláskor külön kérhető a helyi vendégnapló átmásolása.

### Beállítás a közzététel előtt

1. A FamilyQuest Supabase-projektben engedélyezd az e-mailes regisztrációt és az e-mail-cím megerősítését. Állítsd a jelszó minimális hosszát legalább nyolc karakterre.
2. Az **Authentication → URL Configuration** alatt a Site URL és az engedélyezett visszatérési cím legyen `https://vargatamasmarcell-lang.github.io/FamilyQuest/`. Helyi próbához külön engedélyezett címként vehető fel a `http://127.0.0.1:3000/`. Kerüld a teljes GitHub Pages tartomány engedélyezését.
3. A Supabase SQL Editorban futtasd a `supabase/migrations/202612170001_familyquest.sql` fájlt. Az adatbázis a hitelesített felhasználó saját sorát láthatja a `familyquest_journals` táblában. A `familyquest_sync` függvény verzióellenőrzéssel ír. A Data API-ban a public séma legyen elérhető.
4. A `supabase-config.js` fájlban a `projectRef` a projektazonosító, a `publishableKey` az API Keys oldalon elérhető nyilvános, `sb_publishable_` kezdetű kulcs. Üres beállítás esetén az alkalmazás nem kér be jelszót. Adatbázisjelszó, titkos API-kulcs és adminisztrátori kulcs nem kerülhet a kliensbe.
5. Az alapértelmezett Supabase levélküldés tesztelésre szolgál, a címzettek és az óránkénti levelek száma korlátozott lehet. Külső felhasználók meghívása előtt ellenőrizd a korlátokat és az SMTP-beállításokat.

A böngészőteszt a Supabase szerver válaszait szimulálja, így nem küld e-mailt. Két külön böngészőprofilt használ az átmásolás, újracsatlakozás és konfliktuskezelés próbájához. Az adatbázis izolált PostgreSQL-próbája a projekt gyökeréből a `npm install --no-save --ignore-scripts @electric-sql/pglite@0.6.3` és a `node tests/journal.mjs` parancsokkal futtatható. A teszt ideiglenes, memóriában futó adatbázist használ. Kiadás előtt ellenőrizd a valódi levél megérkezését, az oldalra történő visszatérést, a bejelentkezést és a kijelentkezést is.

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
node --check adventure.js
node --check weather.js
node --check planner.js
node --check routing.js
node --check map-ui.js
node --check basemap.js
node --check counties.js
node --check discovery.js
node --check facilities.js
node --check auth.js
node --check sync.js
node --check supabase-config.js
node --check vendor/supabase-auth.min.js
node --check sw.js
python3 tests/check.py
curl -fL --retry 3 https://download.geofabrik.de/europe/hungary-latest.osm.pbf -o hungary.osm.pbf
sh scripts/filter.sh hungary.osm.pbf places.osm.pbf
python3 scripts/generate.py places.osm.pbf data
python3 scripts/roads.py hungary.osm.pbf data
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
- A vendégként rögzített látogatásokat és fotókat helyben a `familyquest.places.v1`, a témát a `familyquest.theme` kulcs tárolja. A tárhely véges, a böngészőadatok törlése adatvesztést okozhat. A **Beállítások** alatt készíts rendszeresen biztonsági mentést. A visszaállítás megerősítés után lecseréli az adatokat. A JSON-mentés személyes adatokat tartalmazhat, kezeld privát fájlként.
- Androidon a Chrome menüjéből telepítheted az alkalmazást. A service worker az alkalmazás saját felületét gyorsítótárazza. A térképhez és az adatfájlok letöltéséhez internetkapcsolat kell.
