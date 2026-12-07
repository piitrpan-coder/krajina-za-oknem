# Krajina za oknem

Ambientní okno, které ví, kde je. Neopakuje to, co vidíte z vlaku: ukazuje skutečný obzor spočítaný z výškových dat, řez zemí pod vámi a průhled skrz planetu. Čisté HTML, ES moduly, Canvas 2D a Web Audio, bez sestavovacího kroku.

## Spuštění

```bash
./start.sh
```

Server poslouchá jen na tomto počítači. Pro přístup z telefonu na stejné Wi-Fi použijte `./start.sh --lan`; GPS, kompas a offline režim ale telefon povolí jen přes HTTPS (nebo na `localhost`).

## Pohyb

Obzor se počítá z výšek každých 400 metrů a mezi výpočty se plynule posouvá: blízké svahy ubíhají rychle, vzdálené hřebeny skoro stojí. Za jízdy přibývají v popředí drobné značky usazené v krajině, aby byl pohyb vidět i v rovině. Značky jsou stylizované, neodpovídají skutečným stromům ani domům.

## Hloubka pohledu

Táhněte prstem svisle (nebo kolečkem, šipkami ↑ ↓, tlačítky):

| Hloubka | Co ukazuje |
|---|---|
| **Shora** | Prstence obzoru, dráha Slunce, vítr, co leží za kopci |
| **Obzor** | Hřebeny v jedenácti vzdálenostech až do 48 km |
| **Řez** | Na trati profil se stanicemi a tunely, na místě řez ve směru pohledu |
| **Průhled** | Pevniny a města na druhé straně Země, Slunce pod obzorem |
| **Pod nohama** | Co leží přímo pod vámi a jestli je tam den |

Vodorovným tažením nebo šipkami ← → se rozhlížíte. `Mezerník` zastaví jízdu nanečisto, `F` přepne celou obrazovku.

## Režie obrazu

Po 20 sekundách bez dotyku začne obraz sám skládat záběry: pohled z okna, vpřed, na nejvyšší hřeben, shora, řez i průhled. Střihy padají na takt Desky a každý styl má vlastní sadu záběrů, světlo a pohyb. Zvláštní záběr dostane blížící se tunel, rozvodí, průjezd zastávkou (do 350 m od ní), mlha, déšť, sníh a bouřka a východ či západ Slunce. Dotek, klávesa nebo kolečko obraz hned vrátí do ruky. V režimu *Podle GPS* režie při delším stání nezasahuje, obraz zůstává v klidu. Tlačítko *Spustit ukázku režie hned* ji zapne bez čekání i při stání v režimu GPS, do prvního dotyku. Vypíná se v *Nastavení → Obraz*; při zapnutém omezení pohybu v systému se kamera nehýbe a záběry se jen prolínají.

## Dokument: pilotní díl

Volitelné vyprávění o trati Olomouc – Praha (Nastavení → Dokument). Hlas telefonu čte věty a titulky je ukazují; hudba při mluvení ustoupí. Scénář je v `src/dil.js` a říká jen to, co aplikace zná nebo spočítala: délku trati a zastávky, rychlost a čas do cíle, tunely z dat trasy, rozvodí u Třebovice, výšku nejvyššího hřebene nad obzorem, polohu a výšku Slunce, počasí a místo na opačné straně Země. Hlas dodává systém (`speechSynthesis`, nic se nestahuje); bez českého hlasu zůstanou titulky. Řídí se polohou na trati, takže funguje ve vlaku podle GPS i při jízdě nanečisto.

## Přestávka

Tlačítko **Přestávka** v liště otevře nabídku patnácti krátkých aktivit, které odvedou pozornost od okna i od cesty. Krajina se při nich nekreslí (šetří baterii), Deska hraje dál a po zavření se vše vrátí. Skoro vše funguje bez sítě.

- Prozkoumat: Jiné světy (vymyšlené planety z čísla), Dnes ve světě (jediná online část: Wikipedie, s offline zásobou), Muzeum neexistujícího, Evoluce v kapce.
- Hrát si: Příběhová hra (sci-fi s několika konci, hudba sleduje náladu), Laboratoř (dotykový nástroj), Modulár (zapojte syntezátor podle zadání), Kolonie (pomalá hra, běží i bez vás).
- Přemýšlet: Případy (logické, vždy s jediným řešením), Fermiho odhady, Spojení a Slovní loviště (obojí s denní hádankou z data).
- Rychle: Blokovka, která komponuje, Rytmus z Desky (klepání do not, které právě hrají), Rychlé kolo (90 s).

Aktivity jsou samostatné moduly v `src/prestavka/` a načítají se až při otevření. Čistá logika má zkoušky v `tests/prestavka.test.mjs`. Chování na skutečném telefonu (hmat her, zvuk při zamčené obrazovce) zatím ověřeno není.

## Rádio

Tlačítko **Rádio** v liště otevře výběr stanic s jazzem, ambientem a elektronikou, k tomu rakouské FM4 a švédské P3. Další stanice lze hledat v adresáři Radio Browser, oblíbené si pamatuje telefon. Stanice hraje přes `<audio>`, takže běží i při zamčené obrazovce, a Desku na tu dobu zastaví; po zastavení nebo při výpadku spojení se Deska vrátí. Spotřeba je zhruba 30 až 60 MB za hodinu. Berou se jen https streamy a rádio nejde míchat s Deskou ani s obrazem, protože cizí streamy se nedají zavést do zvukového grafu.

## Zvuk

V nastavení jsou tři volby: **Deska**, **Jen krajina** a **Ticho**.

### Deska

Elektronická hudba, která se skládá za pochodu a nekončí. Styl vybírá podle toho, co se zrovna děje:

| Podmínky | Styl |
|---|---|
| Déšť, sníh, mlha, bouřka | **Mlha** – zrnité třpyty, pomalé akordy, polámaný puls |
| Tma | **Hlubina** – prodlevy a signály z měst na druhé straně planety, bez rytmu |
| Stání, pomalá jízda, plochý obzor nebo volba bez bicích | **Smyčky** – nestejně dlouhé smyčky |
| Jinak za jízdy | **Koleje** – sekvencer, jehož figuru kreslí obzor |

Styl se mění až po chvíli, kdy změna vydrží, a oba se přes sebe prolnou. V tunelu ztichnou bicí a zvuk se přivře, na rozvodí u Třebovice se změní tónina. Tóny se rozsvěcují na hřebeni;

Se zhasnutým displejem hraje dál. Poloha z GPS se ale v tu chvíli nemusí obnovovat, to záleží na telefonu.

### Oblouk skladby a ladění obrazu

Deska dýchá v obloucích po deseti minutách (`src/deska/arc.js`): tichý nástup, vrchol s bicími a ozdobami, rozpuštění. Podklad (dron, sub, teplé plochy) zní stále, melodické hlasy se v tichu prořeďují a bicí se přidávají s rostoucí silou; členitý obzor a tunel sílu zvedají. Podle síly hudby se ladí i obraz (`View.drawGrade`): chladno a zrnitě v tichu, teplo a záře Slunce na vrcholu. Každý melodický tón zanechá na hřebeni stopu, která zůstane na místě krajiny a asi 36 s se vzdaluje po vrstvách k obzoru, takže obraz ukazuje, co se hrálo před chvílí. Úsporný obraz (Nastavení → Obraz) ladění i stopy vypne; v režimu Automaticky se zapne sám, když se obraz kreslí pomaleji než asi 33 snímků za sekundu nebo když baterie klesne pod 20 % (kde prohlížeč údaj o baterii dává; iPhone ho nedává).

### Jen krajina

Čtecí linka pomalu přejíždí obzor a hraje ho: výška hřebene určuje tón, vzdálenost hlasitost a barvu, poloha stereo. K tomu vítr a déšť podle počasí, rytmus kolejí podle rychlosti, ve hloubce tlumený prostor a města z druhé strany Země.

## Režimy

- **Podle GPS** – tak aplikace vždy začíná. Stojíte-li, je obraz v klidu a ukazuje místo, kde jste; za jízdy se hýbe s vámi. Při výpadku signálu se poloha dopočítá po trati.
- **Jízda nanečisto** – trasa běží sama (1×, 10×, 60×).
- **Jiné místo** – vybrané místo nebo vlastní souřadnice.
- **Držet jako průzor** – kompas a náklon telefonu řídí směr i hloubku.

Aplikace nemá úvodní obrazovku. Zvuk spustí první dotyk, dřív ho prohlížeč nepustí; kdo ho vypne, tomu zůstane vypnutý i příště.

## Data a offline

Výšky se stahují jako dlaždice z [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) a ukládají do zařízení. Před cestou bez signálu použijte *Nastavení → Stáhnout trasu*. Pevniny: Natural Earth. Počasí: Open-Meteo.

## Zkoušky

```bash
npm test
```

## Struktura

- `core/` – trasy, Slunce, telemetrie (poloha, jízda, počasí)
- `src/` – geometrie, výpočet krajiny (worker), obraz, zvuk, ovládání
- `src/deska/` – skladatel, nástroje a živé přehrávání Desky
- `v1/` – předchozí verze aplikace, dostupná na adrese `/v1/`
- `docs/v2/` – návrh a pracovní skici

## Známá omezení

- Trasy jsou lomené čáry mezi stanicemi, ne skutečná geometrie koleje; řez i obzor na trati jsou proto přibližné.
- Spotify Connect a reakce na zvuk z mikrofonu nejsou v této verzi; zůstávají ve `v1/`.
- Obzor sahá do 48 km, vzdálenější vrcholy jsou jen popsané.

## Android `.apk`

Konfigurace Capacitoru (`npm run cap:sync`) v repozitáři zůstává, pro tuto verzi ale zatím nebyla vyzkoušena.
