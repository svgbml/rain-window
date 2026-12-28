# Regenvenster

Zoekt het droogste moment om te vertrekken in de komende uren. Je kiest waar je vertrekt, waar je heen gaat en hoe lang je kunt wachten. Je ziet per vertrektijd hoeveel regen je onderweg krijgt.

*English: finds the driest time to leave in the next hours, by bike or on foot. Use the English button at the top right.*

<!-- screenshots:start -->
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/overview-dark.png"><img src="docs/screenshots/overview.png" alt="Het voorbeeld in Regenvenster" width="1200"></picture>
<!-- screenshots:end -->

## Op je telefoon

1. Download [Rain-Window.apk](https://github.com/svgbml/rain-window/releases/latest/download/Rain-Window.apk) op een telefoon met Android 8 of nieuwer en open het bestand.
2. Vraagt Android erom, sta dan toe dat je browser apps installeert.
3. Kies een route en tik op *Bewaar als vaste tijd* om je dagen, tijden en meldingen in te stellen.

Nieuwe versies biedt de app zelf aan.

## Op de computer

1. Download `Rain-Window.html` bij [Releases](../../releases/latest).
2. Dubbelklik op het bestand. Het opent in je browser.
3. Klik op *kies een plaats* en zoek waar je vertrekt.

Installeren of een account is niet nodig. Op het startscherm staat een verzonnen voorbeeld.

## Wat het kan

- Vertrektijden in de komende 2 tot 12 uur vergelijken, vanaf nu of vanaf een tijd die je kiest
- Meerekenen dat je onderweg van plaats verandert: elke 2 km is een punt op de route
- Laten zien tussen welke tijden je droog blijft, en wat een andere vertrektijd kost
- De route omdraaien voor de terugweg
- Vaste tijden bewaren, zoals elke schooldag tussen 07:45 en 08:30, met het advies voor de volgende keer
- In de app: vooraf een melding met de beste vertrektijd, altijd of alleen als er regen verwacht wordt
- In de app: een widget op je startscherm met de beste vertrektijd en de regen per vertrektijd

<img src="docs/widget.png" alt="De widget met het advies om 08:10 te vertrekken en daaronder de regen per vertrektijd" width="400">

De widget toont de eerstvolgende vaste tijd, of je laatste route als je geen vaste tijden hebt. Zet hem neer met *Zet de widget op je startscherm* in de app. Hij haalt elk half uur een nieuwe verwachting op. Is je vaste tijd nog meer dan drie uur weg, dan doet hij dat hoogstens om de drie uur. Daarvoor wordt je telefoon niet gewekt: staat het scherm uit, dan werkt hij bij zodra je de telefoon weer gebruikt. Rechts staat van hoe laat de verwachting is; met het pijltje werk je hem meteen bij.

## Internet en updates

De verwachting en de plaatsnamen komen van `gpsgadget.buienradar.nl`, `api.open-meteo.com` en `geocoding-api.open-meteo.com`. Die krijgen je zoekwoord en de punten op je route, afgerond op ongeveer 1 kilometer. Gekozen plaatsen worden alleen in je browser bewaard.

Het programma kijkt hoogstens één keer per dag bij GitHub of er een nieuwe versie is; uitzetten kan bij *Uitleg*. Met *Bijwerken* vervangt het zichzelf in Chrome en Edge. In andere browsers download je zo het nieuwe bestand.

De Android-app doet hetzelfde en gebruikt daarnaast deze rechten: je locatie bij benadering (alleen na *Gebruik mijn locatie*), meldingen, een wekker voor de vaste tijden en het installeren van eigen updates. Er is geen server: je telefoon haalt de verwachting zelf op.

## Hoe het rekent

De eerste twee uur komen van de regenradar van Buienradar, per 5 minuten. Daarna gebruikt het programma neerslag per kwartier uit ICON-D2, een model van de Duitse weerdienst. Is een van de twee niet bereikbaar, dan rekent het met de andere en meldt het dat. Voor elke vertrektijd telt het de regen op die valt op de plek waar je op dat moment bent. Omdat een bui eerder of later kan komen, telt de regen bij een kwartier eerder en een kwartier later vertrekken samen voor de helft mee. Bij bijna gelijke tijden wint de vroegste.

## Waar je op moet letten

- Het is een verwachting. Buien kunnen eerder, later of ernaast vallen, vooral in de zomer.
- Tussen radar en model, na ongeveer twee uur, kan de verwachting verspringen.
- De route is een rechte lijn met een gelijkmatige snelheid.
- De voorgestelde duur gaat uit van 16 km/u op de fiets en 5 km/u lopend.
- De grenzen voor droog (onder 0,05 mm), nat (vanaf 0,3 mm) en doornat (vanaf 1 mm) zijn zelf gekozen.
- Buiten het gebied van ICON-D2 kiest de weerdienst een ander model. Dat heeft vaak alleen waarden per uur; het programma meldt dat.
- Getest in Chromium, met de echte regenradar, het echte weermodel en het echte zoeken naar plaatsen. De app is nagebouwd getest: de pagina in Chromium en de Android-kant met Robolectric, ook de widget. Niet getest in Firefox, Safari en op een echte telefoon, en het advies is niet vergeleken met gevallen regen.

## Bronnen

- Regenradar: [Buienradar.nl](https://www.buienradar.nl).
- Weermodel: [Open-Meteo.com](https://open-meteo.com/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), gratis voor niet-commercieel gebruik. Omgerekend naar regen per reis.
- Plaatsnamen: [GeoNames](https://www.geonames.org/), via Open-Meteo.

## Voor ontwikkelaars

Het is een webpagina in JavaScript, omdat die op elke computer opent zonder installatie. Er zijn geen dependencies. `calc.js` bevat het rekenwerk, `app.js` de interface, `text.js` de teksten en `example.js` het verzonnen voorbeeld. `style.css` bepaalt het uiterlijk. De bestanden die met `kit` beginnen zijn in elke tool uit [tool-starter](https://github.com/svgbml/tool-starter) hetzelfde.

```
node --test       # tests
node flow-app.js  # hetzelfde voor de pagina zoals die in de Android-app draait
node build.js     # maakt dist/Rain-Window.html
node flow.js      # speelt het hele gebruik na met een verzonnen weerdienst; --live gebruikt de echte
node look.js      # opent het programma in een browser en maakt schermafbeeldingen (heeft Playwright nodig)
```

De Android-app staat in `android/`: een klein omhulsel in Java om dezelfde pagina, met `fixed.js` en `android.js` voor vaste tijden en meldingen, en `widget.js` voor de inhoud van de widget. `android/build.sh` bouwt en ondertekent hem; de sleutel hoort niet in de repository.

Nieuwe versie uitbrengen: verhoog `version` in `tool.js`, beschrijf de wijzigingen in `NOTES.md`, draai `android/build.sh`, commit `android/release` en start bij *Actions* de workflow *Release*. Die maakt de release en zet het programma op de branch `program`, waar de updater kijkt. De updater werkt alleen als de repository openbaar is.
