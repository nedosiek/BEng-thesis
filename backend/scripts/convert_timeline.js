const fs = require('fs');
const path = require('path');

// Konwerter eksportu osi czasu Google (timeline.json) do pliku GPX z jednego dnia.
// Użycie: node scripts/convert_timeline.js [RRRR-MM-DD] [plik_wejściowy.json]
const inputFilePath = path.resolve(process.argv[3] || path.join(__dirname, '..', 'timeline.json'));
const outputFilePath = path.join(__dirname, '..', 'real_day_track.gpx');

// Data, z której wyciągamy punkty (RRRR-MM-DD)
const TARGET_DATE = process.argv[2] || '2026-10-30';

function parseGeo(geoString) {
  if (!geoString || !geoString.startsWith('geo:')) return null;
  const parts = geoString.replace('geo:', '').split(',');
  if (parts.length < 2) return null;
  return {
    lat: parseFloat(parts[0]),
    lon: parseFloat(parts[1])
  };
}

function run() {
  if (!fs.existsSync(inputFilePath)) {
    console.error(`Nie znaleziono pliku: ${inputFilePath}`);
    return;
  }

  console.log('Wczytywanie pliku JSON...');
  const rawData = fs.readFileSync(inputFilePath, 'utf-8');
  const items = JSON.parse(rawData);

  const points = [];

  for (const item of items) {
    const startTime = item.startTime;
    const endTime = item.endTime;

    if (!startTime || !startTime.startsWith(TARGET_DATE)) {
      continue;
    }

    if (item.visit && item.visit.topCandidate && item.visit.topCandidate.placeLocation) {
      const coords = parseGeo(item.visit.topCandidate.placeLocation);
      if (coords) {
        // Dodajemy punkt wejścia i wyjścia z wizyty, aby zachować czas trwania postoju
        points.push({ lat: coords.lat, lon: coords.lon, time: startTime });
        if (endTime) {
          points.push({ lat: coords.lat, lon: coords.lon, time: endTime });
        }
      }
    } else if (item.activity) {
      const startCoords = parseGeo(item.activity.start);
      const endCoords = parseGeo(item.activity.end);

      if (startCoords && startTime) {
        points.push({ lat: startCoords.lat, lon: startCoords.lon, time: startTime });
      }
      if (endCoords && endTime) {
        points.push({ lat: endCoords.lat, lon: endCoords.lon, time: endTime });
      }
    }
  }

  if (points.length === 0) {
    console.warn(`Brak punktów dla daty: ${TARGET_DATE}`);
    return;
  }

  // Sortowanie chronologiczne
  points.sort((a, b) => new Date(a.time) - new Date(b.time));

  // Generowanie struktury GPX
  const gpxHeader = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="TravelPlanner-TimelineConverter" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>Trasa z osi czasu ${TARGET_DATE}</name>
    <trkseg>`;

  const gpxBody = points
    .map(
      (p) => `      <trkpt lat="${p.lat}" lon="${p.lon}">
        <time>${p.time}</time>
      </trkpt>`
    )
    .join('\n');

  const gpxFooter = `
    </trkseg>
  </trk>
</gpx>`;

  const fullGpx = `${gpxHeader}\n${gpxBody}${gpxFooter}`;

  fs.writeFileSync(outputFilePath, fullGpx, 'utf-8');
  console.log(`Sukces! Wygenerowano plik: ${outputFilePath}`);
  console.log(`Liczba punktów ze znacznikiem czasu: ${points.length}`);
}

run();