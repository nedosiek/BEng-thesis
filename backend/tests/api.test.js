// Test integracyjny warstwy HTTP: uruchamiamy prawdziwą aplikację Express na wolnym porcie
// i sprawdzamy uwierzytelnianie JWT oraz endpoint parsowania GPX (bez bazy danych).
process.env.JWT_SECRET = 'test-secret';

const test = require('node:test');
const assert = require('node:assert');
const jwt = require('jsonwebtoken');

// Podmieniamy moduł bazy na atrapę, żeby test nie wymagał działającego PostgreSQL
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: {} };

const app = require('../index');

let server;
let base;
const token = jwt.sign({ userId: 'u1', email: 'a@b.pl' }, 'test-secret');

test.before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

const gpxFile = () => new Blob([
  `<gpx><trk><trkseg>
    <trkpt lat="51.1000" lon="17.0300"><time>2026-10-30T08:00:00Z</time></trkpt>
    <trkpt lat="51.1100" lon="17.0300"><time>2026-10-30T08:10:00Z</time></trkpt>
  </trkseg></trk></gpx>`,
]);

test('/api/auth/me bez tokena zwraca 401', async () => {
  const res = await fetch(`${base}/api/auth/me`);
  assert.strictEqual(res.status, 401);
});

test('/api/auth/me z błędnym tokenem zwraca 403', async () => {
  const res = await fetch(`${base}/api/auth/me`, { headers: { Authorization: 'Bearer xyz' } });
  assert.strictEqual(res.status, 403);
});

test('/api/auth/me z poprawnym tokenem zwraca dane użytkownika', async () => {
  const res = await fetch(`${base}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
  assert.strictEqual(res.status, 200);
  assert.strictEqual((await res.json()).currentUser.email, 'a@b.pl');
});

test('/api/gps/parse liczy dystans ok. 1,1 km dla 0,01 stopnia szerokości', async () => {
  const form = new FormData();
  form.append('file', gpxFile(), 'ślad.gpx');
  const res = await fetch(`${base}/api/gps/parse`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form,
  });
  const body = await res.json();
  assert.strictEqual(res.status, 200);
  assert.strictEqual(body.totalPoints, 2);
  assert.ok(Math.abs(parseFloat(body.totalDistanceKm) - 1.11) < 0.02);
});

test('/api/gps/parse bez pliku zwraca 400', async () => {
  const res = await fetch(`${base}/api/gps/parse`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: new FormData(),
  });
  assert.strictEqual(res.status, 400);
});

test('/api/trips wymaga uwierzytelnienia', async () => {
  const res = await fetch(`${base}/api/trips`);
  assert.strictEqual(res.status, 401);
});
