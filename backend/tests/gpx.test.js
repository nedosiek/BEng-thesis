const test = require('node:test');
const assert = require('node:assert');
const { parseGpx } = require('../utils/gpx');

const gpx = (body) => `<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">${body}</gpx>`;

test('parsuje punkty z jednego segmentu wraz z czasem i wysokością', async () => {
  const xml = gpx(`<trk><trkseg>
    <trkpt lat="51.1" lon="17.0"><ele>120.5</ele><time>2026-10-30T08:00:00Z</time></trkpt>
    <trkpt lat="51.2" lon="17.1"></trkpt>
  </trkseg></trk>`);
  const pts = await parseGpx(xml);
  assert.strictEqual(pts.length, 2);
  assert.strictEqual(pts[0].elevation, 120.5);
  assert.ok(pts[0].time instanceof Date);
  assert.strictEqual(pts[1].time, null);
});

test('łączy punkty z wielu segmentów i wielu tras', async () => {
  const xml = gpx(`
    <trk><trkseg><trkpt lat="51" lon="17"/><trkpt lat="51.1" lon="17"/></trkseg>
         <trkseg><trkpt lat="51.2" lon="17"/></trkseg></trk>
    <trk><trkseg><trkpt lat="51.3" lon="17"/></trkseg></trk>`);
  assert.strictEqual((await parseGpx(xml)).length, 4);
});

test('pomija punkty z uszkodzonymi współrzędnymi', async () => {
  const xml = gpx(`<trk><trkseg><trkpt lat="abc" lon="17"/><trkpt lat="51" lon="17"/></trkseg></trk>`);
  assert.strictEqual((await parseGpx(xml)).length, 1);
});

test('plik bez punktów lub z niepoprawnym XML kończy się błędem z userMessage', async () => {
  await assert.rejects(parseGpx(gpx('')), (e) => Boolean(e.userMessage));
  await assert.rejects(parseGpx('to nie jest xml <<<'), (e) => Boolean(e.userMessage));
});
