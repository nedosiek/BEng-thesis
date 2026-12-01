const xml2js = require('xml2js');
const { isValidCoordinate } = require('./geo');

// Parsuje zawartość pliku GPX i zwraca płaską listę punktów { lat, lon, elevation, time }.
// Czyta wszystkie <trk> i <trkseg>, nie tylko pierwszy segment (rejestratory często
// dzielą ślad na kilka segmentów po utracie sygnału).
// Rzuca Error z polem userMessage, gdy plik nie jest poprawnym GPX.
async function parseGpx(xmlContent) {
  let parsed;
  try {
    parsed = await new xml2js.Parser().parseStringPromise(xmlContent);
  } catch (err) {
    const e = new Error('Niepoprawny XML');
    e.userMessage = 'Plik nie jest poprawnym dokumentem XML/GPX.';
    throw e;
  }

  const tracks = parsed?.gpx?.trk || [];
  const rawPoints = tracks.flatMap((trk) =>
    (trk.trkseg || []).flatMap((seg) => seg.trkpt || [])
  );

  const points = [];
  for (const pt of rawPoints) {
    const lat = parseFloat(pt.$?.lat);
    const lon = parseFloat(pt.$?.lon);
    if (!isValidCoordinate(lat, lon)) continue; // pomijamy uszkodzone wpisy

    const time = pt.time ? new Date(pt.time[0]) : null;
    points.push({
      lat,
      lon,
      elevation: pt.ele ? parseFloat(pt.ele[0]) : null,
      time: time && !isNaN(time.getTime()) ? time : null,
    });
  }

  if (points.length === 0) {
    const e = new Error('Brak punktów');
    e.userMessage = 'Brak poprawnych punktów trasy (trkpt) w pliku GPX.';
    throw e;
  }

  return points;
}

module.exports = { parseGpx };
