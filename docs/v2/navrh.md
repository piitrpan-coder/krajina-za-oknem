# Krajina za oknem 2: návrh druhé generace

## 1. Hlavní myšlenka

**V1 krajinu napodobuje. V2 ji zná.**

Dnes je obraz náhodný šum se čtyřmi typy terénu. V druhé generaci okno ukazuje to, co je v daném směru skutečně za ním: obzor, řeku, les, obec, světlo a počasí. Zvuk vzniká ze stejných dat.

Beze změny zůstává: klid, žádné účty, funkce bez signálu, žádná honba za pozorností.

## 2. Důkaz, že to jde

Skript [horizon-proto.js](horizon-proto.js) počítá obzor z veřejných výškových dlaždic, se zakřivením Země a refrakcí, do 45 km.

| Pohled | Dlaždic | Vzorků | Čas na Macu (včetně stažení) |
|---|---|---|---|
| ![Olomouc](horizont-olomouc.png) Olomouc k severu | 13 | 70 227 | 1,2 s |
| ![Vík](horizont-vik.png) Vík, Island | 22 | 70 227 | 2,9 s |
| ![Praděd](horizont-praded.png) Praděd k jihu | 14 | 70 227 | 1,3 s |

Omezení prototypu:
- Svislé měřítko se přizpůsobuje každému pohledu, takže kopce jsou zvýrazněné a pohledy mezi sebou nejdou porovnávat.
- Bere nejbližší pixel, proto jsou hrany schodovité (opraví bilineární interpolace).
- Neověřil jsem tvary proti fotografiím ani rychlost na telefonu.
- První pokus přes Open-Meteo Elevation API skončil na limitu požadavků (HTTP 429). Pro obzor jsou potřeba dlaždice.

## 3. Datové vrstvy

| Vrstva | Zdroj | K čemu | Offline | Podmínky (před vydáním ověřit) |
|---|---|---|---|---|
| Reliéf | Terrain Tiles (AWS Open Data) | obzor, nadmořská výška, stoupání | balíček k trase | uvedení zdrojů |
| Trať, voda, lesy, zástavba, mosty, tunely | OpenStreetMap, výřez do PMTiles | geometrie jízdy, co je za oknem | balíček k trase | ODbL, uvedení autorů |
| Názvy a vrcholy | OSM | titulky, popis obzoru | balíček | nahrazuje živé dotazy na Nominatim |
| Počasí a předpověď po trase | Open-Meteo | obloha, srážky, vítr | poslední stav a předpověď | zdarma jen nekomerčně |
| Slunce, Měsíc, hvězdy | výpočet v zařízení, katalog jasných hvězd | skutečná noční obloha | vždy | |
| Vyprávění o místech | Wikipedie (geosearch) | volitelná karta „co míjíme“ | předstažené | CC BY-SA |

**Balíček trasy** je klíčový pojem: jeden soubor s geometrií, výškami, předpočítaným obzorem po 250 m na obě strany, místy a názvy. Vzniká skriptem na počítači, v aplikaci se jen čte. Velikost odhaduji na jednotky MB na trasu; potvrdí první balíček.

## 4. Obraz

- **WebGL2** místo Canvas 2D: hloubka, vzdušná perspektiva, světlo podle azimutu slunce, stíny hřebenů.
- Vrstvy: obloha s rozptylem světla → mraky podle výšek → skutečný obzor → střední plán z OSM → blízké objekty → sklo s kapkami a odrazem interiéru.
- Paralaxa vychází ze skutečné vzdálenosti a rychlosti, ne z ručních koeficientů.
- Volba strany okna. Na místě směr podle kompasu, posun prstem rozhlíží.
- Roční období (sníh, barvy polí a lesů), noční světla podle hustoty zástavby.
- Styly: *Filmový*, *Dřevoryt*, *Radar*. Stejná data, jiný vzhled.
- Výpočty obzoru ve Web Workeru, kreslení přes OffscreenCanvas, kde je k dispozici.

## 5. Zvuk

- **AudioWorklet** místo časovače: plynulý rytmus i na pozadí.
- Prostor podle terénu: ozvěna v údolí, dutost tunelu, dunění mostu, příboj u moře, ptáci za svítání v lese.
- Harmonie se mění pomalu podle reliéfu a denní doby. Obzor lze číst jako melodickou linku.
- Kolejový rytmus jen na kolejích, na silnici šum pneumatik.
- Hrom a blesk z jedné události.
- Media Session API: ovládání ze zamčené obrazovky. Spotify zůstává volitelným doplňkem.

## 6. Poloha a pohyb

- Přichycení na skutečnou kolej, dopočet po ní i v dlouhém tunelu.
- Spojení GPS, akcelerometru a gyroskopu jedním filtrem (Kalmanův).
- Automatické poznání trasy a směru, bez ručního výběru.
- Záznam vlastní cesty a import GPX: libovolná trasa, i pěší nebo autem.

## 7. Prožitek

- **Spuštění jedním dotykem.** Aplikace sama pozná, zda jedete, nebo sedíte.
- Panel nastavení se zmenší na tři volby: kam koukám, jak to vypadá, jak to zní.
- **Deník cest:** mapa, milníky, „pohlednice“ z okna ke sdílení.
- **Vzdálené okno:** podívat se z Olomouce do Víku s jeho světlem a počasím a v jeho místním čase.
- Spánkový časovač, režim na noční stůl, čeština a angličtina, ovládání klávesnicí a respektování omezeného pohybu.

## 8. Technika

- TypeScript a Vite, bez UI frameworku pro scénu.
- Moduly: `geo` (balíčky, obzor), `motion` (poloha), `sky`, `render`, `sound`, `ui`. Mezi nimi jeden typovaný stav.
- Testy fyziky a polohy na nahraných jízdách (GPX přehrávač), srovnávací snímky obrazu, CI na GitHubu.
- Rozpočet: 30 fps na středním telefonu, nižší kreslení při klidné scéně, měřit spotřebu baterie.
- Soukromí: poloha neopouští zařízení kromě dotazu na počasí se zaokrouhlenými souřadnicemi. Žádná analytika.
- V1 zůstane funkční, v2 vzniká vedle a přebírá ověřené části (`sun.js`, fyzika, nálady).

## 9. Etapy

| Etapa | Obsah | Hotovo, když |
|---|---|---|
| M1 Skutečný obzor | režim Na místě s reliéfem, volba směru, mezipaměť dlaždic | Praděd, Olomouc a Vík odpovídají fotografiím; do 3 s na telefonu; funguje offline po prvním načtení |
| M2 Skutečná trasa | balíček Olomouc–Praha z OSM, strana okna, dopočet po koleji | celá jízda offline; odchylka v tunelu pod 200 m |
| M3 Nový obraz | WebGL2, světlo, počasí, období | stabilních 30 fps, hodina provozu bez přehřátí |
| M4 Nový zvuk | AudioWorklet, prostor podle terénu | žádné výpadky na pozadí |
| M5 Cesty | GPX, deník, pohlednice, další trasy | libovolné GPX dá použitelný balíček |

Nativní balíčky (APK, iOS) jsou odložené.

## 10. Rizika

- **Rovina je nudná.** Kolem Pardubic bude obzor plochý; náladu tam musí nést obloha, střední plán a zvuk.
- **Blízké okolí.** Výškový model nezná domy a stromy a z dat OSM je jen odhadne.
- **Rozsah.** Nejdražší jsou balíčky tras a nový renderer. Proto jde obzor první a samostatně.
- **Licence.** Při komerčním vydání se mění podmínky počasí a je nutné viditelné uvedení zdrojů.

## 11. Co rozhodnout

1. Osobní projekt, nebo veřejná aplikace (ovlivní licence a hosting)?
2. Realistický obraz, nebo stylizovaná grafika? Doporučuji stylizovanou: skutečné tvary, malířské podání.
3. Které trasy po koridoru Olomouc–Praha?
