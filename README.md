# Krajina za oknem

Kontemplativní vlakový přehrávač a generativní audiovizuální okno pro Android tablet (PWA i `.apk`) a macOS (Safari). Stavěno bez frameworků v čistém HTML5, CSS3, Vanilla JS, Canvas 2D a Web Audio API.

## Rychlé spuštění

```bash
./start.sh
# nebo na jiném portu:
./start.sh 8080
```

Skript spustí lokální HTTP server, vypíše lokální i LAN adresu a pokusí se otevřít `http://localhost:8080` v prohlížeči.

Po spuštění je výchozí **virtuální trasa Olomouc → Praha** (režim Simulace), takže okamžitě vidíte jedoucí krajinu, trolejové sloupy a filmový titulek stanice. Prvním klepnutím kamkoli do okna spustíte Web Audio generátor, zámek obrazovky (`WakeLock`) a senzor kolébání (`DeviceMotion`).

## Pohledy

- **Okno (`1`)** – Filmové okno s paralaxní krajinou, trolejovým vedením, lomenými kapkami deště, sněžením, mlhou, barvami oblohy podle skutečné výšky slunce (na Islandu i s polární září) a filmovými titulky míjených stanic.
- **Radar (`2`)** – Noční palubní telemetrie (téma Jantar / Led): vektorová mapa trati s polohou vlaku, 24h křivka výšky slunce, graf rychlosti a kolébání vagónu, živý spektrogram zvuku.
- **Hybrid (`3`)** – Filmové okno s poloprůhlednou vrstvou nočního radaru.

## Klávesové zkratky

- `1` / `2` / `3` – přepnutí pohledu (Okno / Radar / Hybrid)
- `Space` – přehrát / pozastavit vlastní hudbu
- `←` / `→` – snížit / zvýšit rychlost vlaku o 10 km/h (vypne auto rychlostní profil)
- `F` – celá obrazovka
- `T` – přepnout téma radaru (Jantar / Led)
- `P` – skrýt / zobrazit ovládací panel

Po 4 sekundách nečinnosti se horní lišta i panel plynule skryjí. První klepnutí do obrazu je jen znovu zobrazí.

## Bezpečný kontext (HTTPS) na tabletu přes LAN

Prohlížeče povolují `Geolocation` (živá GPS), `DeviceMotion` a `Service Worker` (offline PWA) pouze v bezpečném kontextu (`https://` nebo `http://localhost`). Při testování z tabletu přes LAN IP adresu máte tři možnosti:

1. Sestavit nativní Android `.apk` balíček (viz níže, běží pod `https://localhost`).
2. Nasadit statické soubory na libovolný HTTPS hosting.
3. V Chrome na Androidu pro testování dočasně povolit `chrome://flags/#unsafely-treat-insecure-origin-as-secure` pro vaši LAN adresu `http://<IP>:8080`.

## Sestavení Android `.apk` (Capacitor)

```bash
npm install
npm run cap:add
npm run cap:sync
npm run cap:open
```

V Android Studiu poté zkontrolujte `android/app/src/main/AndroidManifest.xml` a ujistěte se, že obsahuje oprávnění pro polohu a udržení zapnuté obrazovky:

```xml
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
<uses-permission android:name="android.permission.WAKE_LOCK" />
```

Pro spolehlivé udržení podsvícení v nativní aplikaci na starších Androidech lze volitelně přidat plugin `@capacitor-community/keep-awake`.

## Známá omezení

- Playlist vlastních skladeb se z bezpečnostních důvodů prohlížeče načítá přes lokální `File` odkazy a **neukládá se mezi spuštěními** – po obnovení stránky je třeba soubory vybrat znovu.
- Počasí z Open-Meteo vyžaduje připojení k internetu pro první stažení; poté se až na neurčito opírá o offline mezipaměť v `localStorage`.
