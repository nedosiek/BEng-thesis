const { calculateDistance } = require('./geo');

/**
 * Wykrywanie postojów (stay points) na podstawie śladu GPS.
 * Dla punktu i szukamy najdalszego kolejnego punktu j, który nadal leży w promieniu
 * maxDistanceMeters od punktu i. Jeśli różnica czasu między nimi wynosi co najmniej
 * minDurationMinutes, cały ten fragment uznajemy za jeden postój (pozycja = średnia
 * współrzędnych). Punkty bez znacznika czasu są pomijane.
 * Złożoność w najgorszym przypadku O(n^2), w praktyce zbliżona do O(n).
 */
function detectStayPoints(points, maxDistanceMeters = 50, minDurationMinutes = 15) {
  const stayPoints = [];
  const minDurationMs = minDurationMinutes * 60 * 1000;
  const n = points.length;
  let i = 0;

  while (i < n) {
    const pi = points[i];
    if (!pi.visited_at) {
      i++;
      continue;
    }

    let j = i + 1;
    let lastWithin = i;

    while (j < n) {
      const pj = points[j];
      if (!pj.visited_at) {
        j++;
        continue;
      }

      const dist = calculateDistance(pi.latitude, pi.longitude, pj.latitude, pj.longitude);

      if (dist <= maxDistanceMeters) {
        lastWithin = j;
        j++;
      } else {
        break;
      }
    }

    const tStart = new Date(points[i].visited_at).getTime();
    const tEnd = new Date(points[lastWithin].visited_at).getTime();
    const durationMs = tEnd - tStart;

    if (durationMs >= minDurationMs) {
      const cluster = points.slice(i, lastWithin + 1);
      const avgLat = cluster.reduce((sum, p) => sum + p.latitude, 0) / cluster.length;
      const avgLon = cluster.reduce((sum, p) => sum + p.longitude, 0) / cluster.length;

      stayPoints.push({
        latitude: avgLat,
        longitude: avgLon,
        arrivedAt: new Date(tStart),
        departedAt: new Date(tEnd),
        localArrivedAt: new Date(tStart).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' }),
        localDepartedAt: new Date(tEnd).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' }),
        durationMinutes: Math.round(durationMs / (60 * 1000)),
        pointCount: cluster.length
      });

      i = lastWithin + 1;
    } else {
      i++;
    }
  }

  return stayPoints;
}

/**
 * Geokodowanie odwrotne (współrzędne -> nazwa miejsca i adres) przez Nominatim (OSM).
 * Przy błędzie sieci zwraca neutralną nazwę zamiast rzucać wyjątek, żeby jeden
 * nieudany punkt nie przerywał analizy całej trasy.
 */
async function reverseGeocode(lat, lon) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`;
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'TravelPlannerThesisProject/1.0 (student project)'
      }
    });

    if (!response.ok) return { suggestedName: 'Punkt na trasie', street: null, primaryAddress: '' };

    const data = await response.json();
    const addr = data.address || {};

    const street = addr.road ? `${addr.road} ${addr.house_number || ''}`.trim() : null;
    const poi = data.name || addr.amenity || addr.building || addr.shop || null;

    let suggestedName = poi;
    if (!suggestedName) {
      suggestedName = street || addr.suburb || (data.display_name || '').split(',')[0] || 'Punkt na trasie';
    }

    return {
      suggestedName,
      street,
      primaryAddress: data.display_name || ''
    };
  } catch (err) {
    console.error('Błąd reverse geocodingu:', err);
    return { suggestedName: 'Punkt na trasie', street: null, primaryAddress: '' };
  }
}

module.exports = { detectStayPoints, reverseGeocode };