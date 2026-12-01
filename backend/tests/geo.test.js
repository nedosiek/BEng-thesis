const test = require('node:test');
const assert = require('node:assert');
const { calculateDistance, isValidCoordinate } = require('../utils/geo');

test('odległość punktu od samego siebie to 0', () => {
  assert.strictEqual(calculateDistance(51.11, 17.03, 51.11, 17.03), 0);
});

test('Wrocław Rynek - Dworzec Główny to ok. 1,3 km', () => {
  // współrzędne: Rynek (51.1099, 17.0326), Dworzec Główny (51.0989, 17.0364)
  const d = calculateDistance(51.1099, 17.0326, 51.0989, 17.0364);
  assert.ok(d > 1200 && d < 1400, `otrzymano ${d} m`);
});

test('jeden stopień szerokości to ok. 111 km', () => {
  const d = calculateDistance(50, 20, 51, 20);
  assert.ok(Math.abs(d - 111195) < 200);
});

test('isValidCoordinate odrzuca NaN i wartości spoza zakresu', () => {
  assert.strictEqual(isValidCoordinate(51, 17), true);
  assert.strictEqual(isValidCoordinate(NaN, 17), false);
  assert.strictEqual(isValidCoordinate(91, 17), false);
  assert.strictEqual(isValidCoordinate(51, 181), false);
});
