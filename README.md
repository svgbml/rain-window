# Regenvenster

Zoekt het droogste moment om te vertrekken in de komende uren. Je kiest waar je vertrekt, waar je heen gaat en hoe lang je kunt wachten. Je ziet per vertrektijd hoeveel regen je onderweg krijgt.

*English: finds the driest time to leave in the next hours, by bike or on foot. Use the English button at the top right.*

<!-- screenshots:start -->
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/overview-dark.png"><img src="docs/screenshots/overview.png" alt="Het voorbeeld in Regenvenster" width="1200"></picture>
<!-- screenshots:end -->

## Gebruiken

1. Download `Rain-Window.html` bij [Releases](../../releases/latest).
2. Dubbelklik op het bestand. Het opent in je browser.
3. Klik op *kies een plaats* en zoek waar je vertrekt.

Installeren of een account is niet nodig. Op het startscherm staat een verzonnen voorbeeld.

## Wat het kan

- Vertrektijden in de komende 2 tot 12 uur vergelijken, vanaf nu of vanaf een tijd die je kiest
- Meerekenen dat je onderweg van plaats verandert: elke 2 km is een punt op de route
- Laten zien tussen welke tijden je droog blijft, en wat een andere vertrektijd kost
- De route omdraaien voor de terugweg

## Internet en updates

De verwachting en de plaatsnamen komen van `gpsgadget.buienradar.nl`, `api.open-meteo.com` en `geocoding-api.open-meteo.com`. Die krijgen je zoekwoord en de punten op je route, afgerond op ongeveer 1 kilometer. Gekozen plaatsen worden alleen in je browser bewaard.

Het programma kijkt hoogstens één keer per dag bij GitHub of er een nieuwe versie is; uitzetten kan bij *Uitleg*. Met *Bijwerken* vervangt het zichzelf in Chrome en Edge. In andere browsers download je zo het nieuwe bestand.

## Hoe het rekent

De eerste twee uur komen van de regenradar van Buienradar, per 5 minuten. Daarna gebruikt het programma neerslag per kwartier uit ICON-D2, een model van de Duitse weerdienst. Is een van de twee niet bereikbaar, dan rekent het met de andere en meldt het dat. Voor elke vertrektijd telt het de regen op die valt op de plek waar je op dat moment bent. Omdat een bui eerder of later kan komen, telt de regen bij een kwartier eerder en een kwartier later vertrekken samen voor de helft mee. Bij bijna gelijke tijden wint de vroegste.

## Waar je op moet letten

- Het is een verwachting. Buien kunnen eerder, later of ernaast vallen, vooral in de zomer.
- Tussen radar en model, na ongeveer twee uur, kan de verwachting verspringen.
- De route is een rechte lijn met een gelijkmatige snelheid.
- De voorgestelde duur gaat uit van 16 km/u op de fiets en 5 km/u lopend.
- De grenzen voor droog (onder 0,05 mm), nat (vanaf 0,3 mm) en doornat (vanaf 1 mm) zijn zelf gekozen.
- Buiten het gebied van ICON-D2 kiest de weerdienst een ander model. Dat heeft vaak alleen waarden per uur; het programma meldt dat.
- Getest in Chromium, met de echte regenradar en het echte zoeken naar plaatsen. Het weermodel is nog alleen met verzonnen antwoorden getest. Niet getest in Firefox, Safari en op een echte telefoon, en het advies is niet vergeleken met gevallen regen.

## Bronnen

- Regenradar: [Buienradar.nl](https://www.buienradar.nl).
- Weermodel: [Open-Meteo.com](https://open-meteo.com/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), gratis voor niet-commercieel gebruik. Omgerekend naar regen per reis.
- Plaatsnamen: [GeoNames](https://www.geonames.org/), via Open-Meteo.

## Voor ontwikkelaars

Het is een webpagina in JavaScript, omdat die op elke computer opent zonder installatie. Er zijn geen dependencies. `calc.js` bevat het rekenwerk, `app.js` de interface, `text.js` de teksten en `example.js` het verzonnen voorbeeld. `style.css` bepaalt het uiterlijk. De bestanden die met `kit` beginnen zijn in elke tool uit [tool-starter](https://github.com/svgbml/tool-starter) hetzelfde.

```
node --test       # tests
node build.js     # maakt dist/Rain-Window.html
node flow.js      # speelt het hele gebruik na met een verzonnen weerdienst; --live gebruikt de echte
node look.js      # opent het programma in een browser en maakt schermafbeeldingen (heeft Playwright nodig)
```

Nieuwe versie uitbrengen: verhoog `version` in `tool.js` en start bij *Actions* de workflow *Release*. Die maakt de release en zet het programma op de branch `program`, waar de updater kijkt. De updater werkt alleen als de repository openbaar is.
