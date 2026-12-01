const test = require('node:test');
const assert = require('node:assert');
const { ramerDouglasPeucker } = require('../utils/rdp');

const pt = (latitude, longitude) => ({ latitude, longitude });

test('mniej niż 3 punkty zwracane bez zmian', () => {
  const pts = [pt(51, 17), pt(51.1, 17.1)];
  assert.deepStrictEqual(ramerDouglasPeucker(pts, 10), pts);
});

test('punkty leżące na prostej są redukowane do końców odcinka', () => {
  const pts = [pt(51.000, 17), pt(51.001, 17), pt(51.002, 17), pt(51.003, 17)];
  const out = ramerDouglasPeucker(pts, 10);
  assert.strictEqual(out.length, 2);
  assert.deepStrictEqual(out[0], pts[0]);
  assert.deepStrictEqual(out[1], pts[3]);
});

test('wyraźny zakręt (ok. 1 km od prostej) zostaje zachowany', () => {
  const pts = [pt(51.00, 17.00), pt(51.00, 17.015), pt(51.01, 17.015)];
  const out = ramerDouglasPeucker(pts, 10);
  assert.strictEqual(out.length, 3);
});

test('większy epsilon daje nie więcej punktów niż mniejszy', () => {
  const pts = Array.from({ length: 200 }, (_, i) => pt(51 + i * 0.0001, 17 + Math.sin(i / 5) * 0.0003));
  assert.ok(ramerDouglasPeucker(pts, 50).length <= ramerDouglasPeucker(pts, 5).length);
});
