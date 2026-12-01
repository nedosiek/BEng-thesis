// Funkcje geometryczne używane w kilku miejscach backendu (parser GPX, stay points).

const EARTH_RADIUS_M = 6371e3;

// Odległość między dwoma punktami na kuli ziemskiej w metrach (wzór haversine).
function calculateDistance(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;

  return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Czy para współrzędnych mieści się w poprawnym zakresie (odrzuca NaN z parseFloat).
function isValidCoordinate(lat, lon) {
  return Number.isFinite(lat) && Number.isFinite(lon) &&
    lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
}

module.exports = { calculateDistance, isValidCoordinate };
