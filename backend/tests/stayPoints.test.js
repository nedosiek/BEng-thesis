const test = require('node:test');
const assert = require('node:assert');
const { detectStayPoints } = require('../utils/stayPoints');

const T0 = Date.parse('2026-10-30T10:00:00Z');
const point = (minutes, lat, lon) => ({
  latitude: lat,
  longitude: lon,
  visited_at: new Date(T0 + minutes * 60 * 1000).toISOString(),
});

test('wykrywa postój 20 min w jednym miejscu', () => {
  const pts = [
    point(0, 51.1100, 17.0300),
    point(5, 51.1100, 17.0301),
    point(10, 51.1101, 17.0300),
    point(20, 51.1100, 17.0300),
    point(30, 51.1200, 17.0500), // wyjście z postoju
  ];
  const result = detectStayPoints(pts, 50, 15);
  assert.strictEqual(result.length, 1);
  assert.strictEqual(result[0].durationMinutes, 20);
  assert.strictEqual(result[0].pointCount, 4);
});

test('krótki postój (5 min) nie jest raportowany', () => {
  const pts = [point(0, 51.11, 17.03), point(5, 51.11, 17.03), point(6, 51.12, 17.05)];
  assert.strictEqual(detectStayPoints(pts, 50, 15).length, 0);
});

test('ciągły ruch nie daje postojów', () => {
  const pts = Array.from({ length: 10 }, (_, i) => point(i * 5, 51.11 + i * 0.01, 17.03));
  assert.strictEqual(detectStayPoints(pts, 50, 15).length, 0);
});

test('punkty bez czasu są pomijane i nie powodują błędu', () => {
  const pts = [{ latitude: 51.11, longitude: 17.03, visited_at: null }, point(0, 51.11, 17.03), point(20, 51.11, 17.03)];
  assert.strictEqual(detectStayPoints(pts, 50, 15).length, 1);
});

test('dwa osobne postoje na jednej trasie', () => {
  const pts = [
    point(0, 51.10, 17.00), point(20, 51.10, 17.00),
    point(40, 51.15, 17.10), point(70, 51.15, 17.10),
  ];
  assert.strictEqual(detectStayPoints(pts, 50, 15).length, 2);
});
