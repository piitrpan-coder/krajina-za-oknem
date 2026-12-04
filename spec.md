# Projekt: Krajina za oknem (Reaktivní vlakový přehrávač a generativní okno)

## 1. Účel a filozofie aplikace
Kontemplativní audiovizuální přehrávač a generátor pro Android tablet (PWA s přípravou na sestavení `.apk`) a macOS (Safari), vytvořený pro cesty vlakem na koridoru (Olomouc–Praha–Břeclav) a cesty po Islandu.
Aplikace propojuje poslech vlastních lokálních hudebních souborů a procedurálně generovaného ambientního soundtracku s fyzickou telemetrií cesty:
- **Rychlost pohybu (`0–160 km/h`)** s realistickou vlakovou setrvačností při výpadcích GPS v tunelech.
- **Skutečná výška slunce nad/pod obzorem** (počítaná 100% offline z GPS a času).
- **Skutečné počasí za oknem** (bezklíčové Open-Meteo API s offline mezipamětí).
- **Geografické milníky (Waypoints)** míjených stanic a míst.

## 2. Technologický stack
- **Jádro:** Čisté HTML5, CSS3, Vanilla JavaScript (ES6+), HTML5 Canvas (2D / WebGL) a Web Audio API. Žádné těžké UI frameworky.
- **Offline & Android podpora:** PWA (`manifest.json`, `sw.js`, `WakeLock API` proti zhasínání displeje) + připravená konfigurace pro zabalení do nativního Android `.apk` (přes Capacitor).

## 3. Modul 1: Telemetrie, fyzika vlaku a virtuální trasy (`telemetry.js`)
Musí spolehlivě fungovat i v pokoveném vagónu, v tunelu nebo doma u stolu:
1. **Živá GPS + Vlaková setrvačnost (Inerční filtr):**
   - Čte `navigator.geolocation.watchPosition`.
   - Pokud GPS signál v tunelu vypadne (až na 90 sekund), rychlost nespadne skokově na nulu, ale drží plynulou fyzikální setrvačnost. Při skutečném zastavení ve stanici vlak plynule „dobrzdí“.
2. **Senzor kolébání vagónu (`DeviceMotion API`):**
   - Měří mikrovibrace akcelerometru tabletu (pásmo 1–8 Hz typické pro jízdu po kolejích) a vytváří parametr `railSway` (0.0 až 1.0), který jemně moduluje zvuk i obraz.
3. **Offline astronomický výpočet světla (`sun.js`):**
   - Čistě matematicky z `(lat, lon, timestamp)` počítá výšku slunce ve stupních (`solarAltitude`).
   - Plynule určuje fázi dne: *Den* (`> 10°`), *Zlatá hodinka* (`0° až 10°`), *Modrá hodinka / Občanský soumrak* (`-6° až 0°`), *Nautický soumrak* (`-12° až -6°`), *Hluboká noc* (`< -12°`).
4. **Počasí za oknem (Open-Meteo API + Offline Cache):**
   - Jednou za 15 minut (nebo při posunu o > 15 km) zavolá bezplatné `https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&current=temperature_2m,weather_code,wind_speed_10m,cloud_cover`.
   - Výsledek ukládá do `localStorage`. Při výpadku internetu na trati plynule drží poslední známé počasí (`clear`, `cloudy`, `fog`, `rain`, `snow`, `storm`).
5. **Vestavěné trasy (Režim „Virtuální jízda“ a databáze milníků):**
   - Přepínač mezi **Živou GPS** a **Simulovanou jízdou** po reálných souřadnicích a rychlostních profilech:
     - *Trasa A: Koridor Olomouc → Zábřeh → Hoštejn → Česká Třebová → Pardubice → Kolín → Praha*
     - *Trasa B: Moravský koridor Břeclav → Hodonín → Staré Město → Přerov → Olomouc*
     - *Trasa C: Island – Reykjavík → Selfoss → Skógafoss → Vík (Ring Road)*
   - Při míjení milníku (do 3 km) aktivuje tichou událost pro vykreslení filmového titulku v obraze.

## 4. Modul 2: Duální zvukový engine (`audio-engine.js`)
Spojuje přehrávač vlastních souborů a procedurální generátor s plynulým křížovým prolínáním:
1. **Přehrávač vlastních skladeb (Lokální soubory):**
   - Načtení jednoho nebo více audio souborů (`.mp3`, `.flac`, `.wav`, `.ogg`, `.m4a`) z úložiště tabletu/Macu, správa playlistu, plynulý crossfade mezi skladbami a real-time FFT frekvenční analýza (`AnalyserNode` – basy, středy, výšky).
2. **Generativní ambientní soundtrack cesty (Web Audio API):**
   - Skládá se v reálném čase bez externích souborů:
     - *Základní harmonický dron / pad:* Ladění a barva filtru (`BiquadFilterNode`) se otevírá s rychlostí vlaku (`0 km/h` = tichý hluboký klid ve stanici; `160 km/h` = plný, hřejivý vícehlasý akord). Výška slunce ovlivňuje harmonii (durově-melancholická ve zlaté hodince, temnější mollová/kvintová v noci).
     - *Vrstva počasí:* Procedurální déšť a vítr modulovaný skutečnou rychlostí větru a srážkami z Open-Meteo.
     - *Kolejový pulz:* Velmi jemný nízkofrekvenční rytmický tep odvozený z rychlosti jízdy (přejezdy pražců / dilatací).
3. **Mixážní lišta:**
   - Dva hlavní posuvníky: `Moje hudba (0–100 %)` a `Zvuk krajiny a vlaku (0–100 %)` + tlačítko pro automatické zesílení zvuku krajiny v tichých pasážích mezi skladbami.

## 5. Modul 3: Duální vizuální engine (`visualizer.js`)
Uživatel může jedním klepnutím přepínat mezi 3 pohledy:

1. **Pohled A: „Filmové okno“ (Generative Cinema Canvas)**
   - Pomalá, hypnotická paralaxa pohledu z okna vlaku (žádné agresivní blikání):
     - **Obloha a světlo:** Plynulý gradient přesně odpovídající vypočtenému úhlu slunce (`solarAltitude`) a oblačnosti (na Islandu v noci při jasné obloze s jemnou procedurální polární září).
     - **Vrstvy krajiny (Paralaxa řízená rychlostí vlaku):** Vzdálený horizont (hory/kopce), střední plán (siluety stromů, polí, vzdálených městeček s teplými okny v noci), přední plán (rychle se míhající siluety sloupů trolejového vedení a drátů, které se vlní nahoru a dolů).
     - **Sklo okna a počasí:** Při dešti po přední vrstvě pomalu stékají a chvějí se kapky vody lomící světla z pozadí; při mlze se vrstvy halí do difuzního oparu.
     - **Reakce na hudbu (FFT):** Basy jemně rozechvívají odrazy světel a mlhu, výšky modulují jas hvězd/kapek.
     - **Filmové titulky míst:** Při průjezdu kolem milníku (např. Česká Třebová, Hoštejn, Vík) se v rohu okna jemně prolne filmová typografie: `HOŠTEJN · 142 km/h · soumrak (-4.1°) · mlha`.

2. **Pohled B: „Noční radar / Palubní telemetrie“**
   - Temná přístrojová estetika (monochromatická jantarová / ledově modrá na OLED černém pozadí):
     - Vektorová mapa/křivka aktuální trati s vyznačenými stanicemi, polohou vlaku a vzdáleností do dalšího milníku.
     - Křivka sluneční dráhy (horizont + aktuální poloha slunce ve stupních).
     - Živý graf setrvačnosti rychlosti (`km/h`), vibrací vagónu a jemný spektrogram zvuku.

3. **Pohled C: „Hybridní (Okno + HUD)“**
   - Filmové okno na pozadí s jemně prolnutou poloprůhlednou telemetrickou vrstvou radaru přes sklo.

## 6. Plán implementace po krocích
- **Krok 1:** Kostra aplikace (`index.html`, `style.css`), OLED tmavé rozhraní s automatickým skrýváním ovládacích prvků při nečinnosti (aby zbylo jen čisté okno/radar) + Modul 1 (`telemetry.js` a `sun.js` včetně virtuálních tras Olomouc–Praha, Břeclav–Olomouc a Reykjavík–Vík).
- **Krok 2:** Modul 3 (`visualizer.js`) – kompletní Canvas vykreslování pro „Filmové okno“ (paralaxa krajiny, trolejové sloupy, kapky na skle, barvy soumraku, filmové titulky stanic) i „Noční radar“.
- **Krok 3:** Modul 2 (`audio-engine.js`) – přehrávač lokálních audio souborů s FFT analýzou + procedurální generativní soundtrack cesty reagující na rychlost, světlo a počasí.
- **Krok 4:** Offline PWA podpora (`manifest.json`, `sw.js`, `WakeLock`), lokální spouštěcí skript `start.sh` a návod/konfigurace (`capacitor.config.json`) pro volitelné sestavení `.apk` balíčku pro Android.