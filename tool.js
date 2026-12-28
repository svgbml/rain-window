'use strict';
// Everything that differs per tool and is needed in more than one place.
const TOOL = {
  id: 'rain-window',          // name of the repository; also the prefix for everything stored in the browser
  version: '0.3.0',      // the release gets the same number, with a v in front
  file: 'Rain-Window.html',      // the finished program in dist/
  connect: ["https://gpsgadget.buienradar.nl/data/","https://api.open-meteo.com/","https://geocoding-api.open-meteo.com/"],  // addresses the tool gets data from; if empty, the browser blocks all internet once a file is open
};
if (typeof module !== 'undefined') module.exports = TOOL;
