// Odległość punktu P od odcinka AB (w metrach, przybliżenie kartezjańskie dla bliskich punktów GPS)
function perpendicularDistance(p, a, b) {
  // Przeliczenie stopni na metry w otoczeniu punktu
  const latToMeters = 111320;
  const lonToMeters = 111320 * Math.cos((a.latitude * Math.PI) / 180);

  const x = (p.longitude - a.longitude) * lonToMeters;
  const y = (p.latitude - a.latitude) * latToMeters;

  const x2 = (b.longitude - a.longitude) * lonToMeters;
  const y2 = (b.latitude - a.latitude) * latToMeters;

  const dot = x * x2 + y * y2;
  const lenSq = x2 * x2 + y2 * y2;
  let param = -1;

  if (lenSq !== 0) {
    param = dot / lenSq;
  }

  let xx, yy;

  if (param < 0) {
    xx = 0;
    yy = 0;
  } else if (param > 1) {
    xx = x2;
    yy = y2;
  } else {
    xx = param * x2;
    yy = param * y2;
  }

  const dx = x - xx;
  const dy = y - yy;

  return Math.sqrt(dx * dx + dy * dy);
}

// Algorytm Ramera-Douglasa-Peuckera: upraszcza ślad, zostawiając tylko punkty, które
// odchylają się od linii prostej o więcej niż epsilonMeters. Dzięki temu na mapie
// rysujemy kilkaset punktów zamiast kilkudziesięciu tysięcy z surowego logu GPS.
function ramerDouglasPeucker(points, epsilonMeters = 10) {
  if (points.length < 3) {
    return points;
  }

  let maxDistance = 0;
  let index = 0;

  const startPoint = points[0];
  const endPoint = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const distance = perpendicularDistance(points[i], startPoint, endPoint);
    if (distance > maxDistance) {
      index = i;
      maxDistance = distance;
    }
  }

  if (maxDistance > epsilonMeters) {
    // Punkt ma znaczenie – dzielimy i wywołujemy rekurencyjnie
    const recResults1 = ramerDouglasPeucker(points.slice(0, index + 1), epsilonMeters);
    const recResults2 = ramerDouglasPeucker(points.slice(index), epsilonMeters);

    return recResults1.slice(0, -1).concat(recResults2);
  } else {
    // Wszystkie punkty pośrednie można pominąć bez widocznej utraty kształtu trasy
    return [startPoint, endPoint];
  }
}

module.exports = { ramerDouglasPeucker };