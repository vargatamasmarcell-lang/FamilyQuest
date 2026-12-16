# FamilyQuest V0.1

Magyar nyelvű, mobilbarát családi élménynapló. Nincs szükség npm-re, szerverre, API-kulcsra vagy előfizetésre.

## GitHub Pages telepítés

1. Csomagold ki a FamilyQuest-v0.1.zip fájlt. A benne lévő fájlokat és az `icons` mappát a repository **gyökerébe** töltsd fel, ne egy külön FamilyQuest almappába.
2. Nyisd meg: https://github.com/vargatamasmarcell-lang/FamilyQuest
3. Add file → Upload files. Húzd be a fájlokat és az icons mappát. Commit changes a main branchre. A meglévő README és LICENSE maradhat.
4. Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: main / (root) → Save.
5. A Pages felületén megjelenő közzétett oldal várható címe: https://vargatamasmarcell-lang.github.io/FamilyQuest/

## Használat

- Új hely: adj nevet, válassz kategóriát, státuszt, dátumot, értékelést. Válassz koordinátát a térképen vagy használd a GPS gombot (HTTPS és böngészőengedély szükséges). Mentés után a hely megjelenik a térképen.
- A hely adatlapján szerkesztheted, törölheted, kedvencnek jelölheted vagy meglátogatottá alakíthatod a bakancslistás helyet.
- A fejléc keresője a **saját, mentett helyek** között keres, nem az interneten.
- Beállítások: opcionális mintahelyek, JSON export/import. Az import lecseréli a jelenlegi adatokat; előtte készíts mentést. Az export saját képeket és koordinátákat is tartalmaz, kezeld privát fájlként.
- Android: Chrome → menü → Alkalmazás telepítése / Hozzáadás a kezdőképernyőhöz (ha elérhető).

## Korlátok és adatvédelem

- A V0.1 egyetlen böngészőben tárolja az adatokat (LocalStorage). Nincs bejelentkezés, családi szinkron, központi adatbázis. A böngészőadatok törlése adatvesztést okozhat. Privát módban a mentés nem feltétlenül tartós.
- Helyenként egy fotó menthető, amelyet az alkalmazás helyben JPEG-re tömörít. A böngésző LocalStorage kapacitása korlátozott, ezért sok fotó esetén a mentés megtelhet; használj rendszeresen JSON mentést.
- A forráskód publikus, a látogatások nem kerülnek a repositoryba. Az exportált JSON fájlt ne töltsd fel a publikus repositoryba.
- Leaflet 1.9.4 az unpkg CDN-ről, a térképcsempék a CARTO / OpenStreetMap szolgáltatóktól érkeznek. A térkép működéséhez internet kell, a szolgáltatók feltételei és elérhetősége érvényesek. A térképszolgáltatók technikai hozzáférési adatokat (például IP-címet és a megjelenített csempéket) kapnak. Nincs külső geokódolás.
- A PWA service worker az alkalmazás saját fájljait gyorsítótárazza, nem tölti le a térképcsempéket offline használatra.
- Következő tervezett fejlesztés: Supabase adatbázis, felhasználók, családi jogosultságok és privát fotótárhely.

## Helyi teszt

A mappában futtasd: `python -m http.server 8000`, majd nyisd meg a http://localhost:8000 címet. A böngészőben a GitHub Pages és a localhost külön tárhelyet használ.

## Ellenőrzések

A JavaScript fájlok Node.js szintaktikai ellenőrzése sikeres. Chromiumban, szimulált helyi tárhellyel, a külső hálózati erőforrások nélkül ellenőrizve: hely létrehozása, visszatöltés, szerkesztés, törlés, témaváltás, mintaadatok kezelése, mobilmenü, bakancslistás hely meglátogatottá alakítása és 390 px-es mobilnézet vízszintes túlcsordulás nélkül. A környezet a valódi helyi webkiszolgáló elérését blokkolta, ezért a külső térképcsempék, a valós tárhely, GPS és telepített PWA teljes integrációs tesztje még szükséges a GitHub Pages oldalon.
