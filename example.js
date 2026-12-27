'use strict';
// Invented weather and places for the example button. Never put real data here: it ends up in a public repository.
globalThis.Example = {
  trip: { from: { name: 'Voorbeeldstad', lat: 52, lon: 5 }, to: { name: 'Fictiedorp', lat: 52.03, lon: 5.05 }, mode: 'bike', minutes: 25, early: '', hours: 4 },
  // mm per 15 minutes from now on: a shower, a dry gap, another shower
  mm: [0.2, 0.6, 0.9, 0.5, 0.2, 0, 0, 0, 0, 0, 0, 0, 0.1, 0.4, 0.7, 0.5, 0.3, 0.1, 0, 0.1, 0.2, 0.1, 0, 0],
  // The same shape as the answers of Open-Meteo.
  rain(now) {
    const start = Math.floor(now / 9e5) * 900;
    return { minutely_15: { time: this.mm.map((_, i) => start + (i + 1) * 900), precipitation: this.mm } };
  },
  chance(now) {
    const start = Math.floor(now / 36e5) * 3600, p = [90, 25, 20, 70, 80, 45, 40];
    return { hourly: { time: p.map((_, i) => start + (i + 1) * 3600), precipitation_probability: p } };
  },
};
