const express = require('express');
const multer = require('multer');
const prisma = require('../db');
const authenticateToken = require('../middleware/auth');
const { ramerDouglasPeucker } = require('../utils/rdp');
const { detectStayPoints, reverseGeocode } = require('../utils/stayPoints');
const { parseGpx } = require('../utils/gpx');
const { calculateDistance, isValidCoordinate } = require('../utils/geo');
const { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { s3Client, uploadGpxToS3 } = require('../utils/s3');
const { generateTripSummary, generateTravelPlan, suggestPlaceNames } = require('../utils/gemini');

const router = express.Router();
// Pliki GPX z kilku dni potrafią ważyć sporo, ale 20 MB w zupełności wystarcza
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // max 5 MB
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Dozwolone są wyłącznie pliki graficzne (JPG, PNG, WEBP).'));
    }
  },
});

// 1. IMPORT ŚLADU GPX, UPLOAD DO S3 I ZAPIS WYCIECZKI W BAZIE
router.post('/import-gpx', authenticateToken, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Nie przesłano pliku GPX.' });
    }

    const { title, destination } = req.body;
    if (!title || !destination) {
      return res.status(400).json({ error: 'Pola "title" oraz "destination" są wymagane.' });
    }

    // Najpierw parsujemy i walidujemy plik, dopiero potem wysyłamy go do S3,
    // żeby uszkodzone pliki nie zostawiały śmieci w buckecie.
    let gpxPoints;
    try {
      gpxPoints = await parseGpx(req.file.buffer.toString('utf-8'));
    } catch (parseErr) {
      if (parseErr.userMessage) {
        return res.status(400).json({ error: parseErr.userMessage });
      }
      throw parseErr;
    }

    let s3Data = { s3Key: null, s3Url: null };
    try {
      s3Data = await uploadGpxToS3(req.file.buffer, req.file.originalname, req.user.userId);
      console.log('Plik GPX zapisany w S3:', s3Data.s3Key);
    } catch (s3Err) {
      console.error('Błąd uploadu do magazynu S3:', s3Err);
      return res.status(500).json({ error: 'Błąd podczas zapisu pliku GPX w chmurze S3.' });
    }

    // Surowe punkty z logu GPS są niepotwierdzone - potwierdzone będą dopiero
    // postoje zaakceptowane przez użytkownika w panelu weryfikacji.
    const pointsData = gpxPoints.map((pt, index) => ({
      name: `Punkt ${index + 1}`,
      latitude: pt.lat,
      longitude: pt.lon,
      visited_at: pt.time,
      order_index: index,
      is_confirmed: false
    }));

    const startDate = pointsData[0]?.visited_at || new Date();
    const endDate = pointsData[pointsData.length - 1]?.visited_at || new Date();

    const newTrip = await prisma.trips.create({
      data: {
        user_id: req.user.userId,
        title,
        destination,
        start_date: startDate,
        end_date: endDate,
        status: 'COMPLETED',
        s3_key: s3Data.s3Key,
        s3_url: s3Data.s3Url,
        trip_points: {
          create: pointsData
        }
      },
      include: {
        trip_points: {
          take: 5,
          orderBy: { order_index: 'asc' }
        }
      }
    });

    res.status(201).json({
      message: 'Trasa GPX została pomyślnie zapisana w chmurze S3 oraz w bazie danych.',
      tripId: newTrip.id,
      title: newTrip.title,
      s3_key: newTrip.s3_key,
      s3_url: newTrip.s3_url,
      totalPointsSaved: pointsData.length,
      samplePoints: newTrip.trip_points
    });
  } catch (error) {
    console.error('Błąd importu GPX:', error);
    res.status(500).json({ error: 'Błąd podczas importu śladu GPS do bazy danych.' });
  }
});

// 2. POBRANIE LISTY WSZYSTKICH WYCIECZEK UŻYTKOWNIKA
router.get('/', authenticateToken, async (req, res) => {
  try {
    const userTrips = await prisma.trips.findMany({
      where: { user_id: req.user.userId },
      orderBy: { created_at: 'desc' },
      include: {
        _count: {
          select: { trip_points: true }
        }
      }
    });

    res.json({
      totalTrips: userTrips.length,
      trips: userTrips
    });
  } catch (error) {
    console.error('Błąd pobierania wycieczek:', error);
    res.status(500).json({ error: 'Błąd serwera podczas pobierania wycieczek.' });
  }
});

// MODUŁ REKOMENDACJI BUDŻETOWYCH I PLANERA AI (OŚ CZASU)
router.post('/plan', authenticateToken, async (req, res) => {
  try {
    const { destination, budget, days, preferences } = req.body;

    if (!budget || !days) {
      return res.status(400).json({ error: 'Podaj budżet oraz liczbę dni podróży.' });
    }

    const plan = await generateTravelPlan({
      destination: destination || '',
      budget: Number(budget),
      days: Math.min(Math.max(Number(days), 1), 7),
      preferences: preferences || ''
    });

    res.json(plan);
  } catch (error) {
    console.error('Błąd generowania planu AI:', error);
    // 503 po stronie Google to chwilowe przeciążenie, a nie błąd aplikacji - mówimy to użytkownikowi
    if (/503|UNAVAILABLE|429|RESOURCE_EXHAUSTED/i.test(error.message)) {
      return res.status(503).json({ error: 'Serwery AI są chwilowo przeciążone. Spróbuj ponownie za minutę.' });
    }
    res.status(500).json({ error: 'Nie udało się wygenerować planu podróży.' });
  }
});

// ZAPIS WYGENEROWANEGO PLANU JAKO WYCIECZKI (status PLANNED)
router.post('/save-plan', authenticateToken, async (req, res) => {
  try {
    const { plan } = req.body;
    if (!plan || !Array.isArray(plan.timeline) || plan.timeline.length === 0) {
      return res.status(400).json({ error: 'Brak poprawnego planu do zapisania.' });
    }

    // Płaska lista aktywności z współrzędnymi, w kolejności dni i godzin
    const pointsData = [];
    for (const day of plan.timeline) {
      for (const act of day.activities || []) {
        if (!isValidCoordinate(Number(act.lat), Number(act.lng))) continue;
        pointsData.push({
          name: String(act.title || 'Miejsce').slice(0, 255),
          latitude: Number(act.lat),
          longitude: Number(act.lng),
          description: `Dzień ${day.day}, ${act.time || ''}: ${act.description || ''}`.trim(),
          order_index: pointsData.length,
          is_confirmed: false
        });
      }
    }

    // Kopia całego planu (JSON) w chmurze - baza trzyma tylko punkty trasy
    let s3Data = { s3Key: null, s3Url: null };
    try {
      s3Data = await uploadGpxToS3(
        Buffer.from(JSON.stringify(plan), 'utf-8'), 'plan.json', req.user.userId, 'application/json'
      );
    } catch (s3Err) {
      console.warn('Nie udało się zapisać planu w S3 (zapisuję tylko w bazie):', s3Err.message);
    }

    const budget = parseInt(String(plan.estimatedTotalCost || '').replace(/\D/g, ''), 10);

    const trip = await prisma.trips.create({
      data: {
        user_id: req.user.userId,
        title: String(plan.tripTitle || 'Plan podróży').slice(0, 255),
        destination: String(plan.destination || 'Nieznany cel').slice(0, 255),
        budget_estimate: Number.isFinite(budget) ? budget : null,
        status: 'PLANNED',
        s3_key: s3Data.s3Key,
        s3_url: s3Data.s3Url,
        trip_points: { create: pointsData }
      }
    });

    res.status(201).json({ message: 'Plan zapisany.', tripId: trip.id, pointsSaved: pointsData.length });
  } catch (error) {
    console.error('Błąd zapisu planu:', error);
    res.status(500).json({ error: 'Nie udało się zapisać planu.' });
  }
});

// MAPA ŚWIATA: wszystkie potwierdzone miejsca użytkownika ze wszystkich jego wycieczek
router.get('/visited', authenticateToken, async (req, res) => {
  try {
    const places = await prisma.trip_points.findMany({
      where: { is_confirmed: true, trips: { user_id: req.user.userId } },
      select: {
        id: true,
        name: true,
        latitude: true,
        longitude: true,
        visited_at: true,
        trips: { select: { id: true, title: true, destination: true } }
      },
      orderBy: { visited_at: 'asc' },
      take: 5000
    });
    res.json({ total: places.length, places });
  } catch (error) {
    console.error('Błąd pobierania odwiedzonych miejsc:', error);
    res.status(500).json({ error: 'Błąd serwera.' });
  }
});

// 3. POBRANIE TRASY Z POSORTOWANYMI PUNKTAMI (POD MAPĘ LEAFLET)
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    const trip = await prisma.trips.findFirst({
      where: { id, user_id: req.user.userId },
      include: {
        trip_points: {
          orderBy: { order_index: 'asc' }
        }
      }
    });

    if (!trip) {
      return res.status(404).json({ error: 'Nie znaleziono wycieczki.' });
    }

    res.json(trip);
  } catch (error) {
    console.error('Błąd pobierania wycieczki:', error);
    res.status(500).json({ error: 'Błąd serwera.' });
  }
});

// 3a. POBRANIE UPROSZCZONEJ TRASY (RAMER-DOUGLAS-PEUCKER)
router.get('/:id/simplified', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const epsilon = Math.max(parseFloat(req.query.epsilon) || 10, 1); // tolerancja w metrach

    const trip = await prisma.trips.findFirst({
      where: { id, user_id: req.user.userId },
      include: {
        trip_points: {
          orderBy: { order_index: 'asc' }
        }
      }
    });

    if (!trip) {
      return res.status(404).json({ error: 'Nie znaleziono wycieczki.' });
    }

    const rawPoints = trip.trip_points;
    const simplifiedPoints = ramerDouglasPeucker(rawPoints, epsilon);
    // przy pustej trasie nie dzielimy przez zero
    const reductionPercent = rawPoints.length === 0
      ? '0.00'
      : (((rawPoints.length - simplifiedPoints.length) / rawPoints.length) * 100).toFixed(2);

    res.json({
      tripId: trip.id,
      title: trip.title,
      epsilonMeters: epsilon,
      originalPointCount: rawPoints.length,
      simplifiedPointCount: simplifiedPoints.length,
      reduction: `${reductionPercent}%`,
      points: simplifiedPoints
    });
  } catch (error) {
    console.error('Błąd upraszczania trasy:', error);
    res.status(500).json({ error: 'Błąd podczas upraszczania trasy.' });
  }
});

// 3b. WYKRYWANIE POSTOJÓW + REVERSE GEOCODING (NOMINATIM), opcjonalnie nazwy z LLM (?llm=true)
router.get('/:id/stay-points', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const maxDistance = parseFloat(req.query.maxDistance) || 50;
    const minDuration = parseFloat(req.query.minDuration) || 15;

    const trip = await prisma.trips.findFirst({
      where: { id, user_id: req.user.userId },
      include: {
        trip_points: { orderBy: { order_index: 'asc' } }
      }
    });

    if (!trip) {
      return res.status(404).json({ error: 'Nie znaleziono wycieczki.' });
    }

    // Postoje, które użytkownik już zatwierdził, nie powinny wracać jako propozycje
    const confirmed = trip.trip_points.filter((p) => p.is_confirmed);
    const detected = detectStayPoints(trip.trip_points, maxDistance, minDuration).filter(
      (sp) => !confirmed.some((c) => calculateDistance(sp.latitude, sp.longitude, c.latitude, c.longitude) <= maxDistance)
    );

    const enrichedStayPoints = [];
    for (const sp of detected) {
      const geoInfo = await reverseGeocode(sp.latitude, sp.longitude);
      enrichedStayPoints.push({
        ...sp,
        suggestedName: geoInfo.suggestedName,
        street: geoInfo.street,
        primaryAddress: geoInfo.primaryAddress
      });
      // Polityka Nominatim: maksymalnie 1 zapytanie na sekundę
      await new Promise((r) => setTimeout(r, 1100));
    }

    // Wnioskowanie przez LLM o rodzaju odwiedzonego miejsca (czas + współrzędne + adres)
    if (req.query.llm === 'true' && enrichedStayPoints.length > 0) {
      try {
        const suggestions = await suggestPlaceNames(enrichedStayPoints);
        suggestions.forEach((sug) => {
          const target = enrichedStayPoints[sug.index];
          if (target && sug.name) {
            target.suggestedName = sug.name;
            target.llmCategory = sug.category || null;
          }
        });
      } catch (llmErr) {
        console.warn('LLM nie zwrócił nazw miejsc, zostają nazwy z Nominatim:', llmErr.message);
      }
    }

    res.json({
      tripId: trip.id,
      title: trip.title,
      parameters: {
        maxDistanceMeters: maxDistance,
        minDurationMinutes: minDuration
      },
      totalStayPointsDetected: enrichedStayPoints.length,
      stayPoints: enrichedStayPoints
    });
  } catch (error) {
    console.error('Błąd analizy postojów:', error);
    res.status(500).json({ error: 'Wystąpił błąd podczas analizy postojów.' });
  }
});

// 4. USUNIĘCIE CAŁEJ WYCIECZKI
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    const trip = await prisma.trips.findFirst({
      where: { id, user_id: req.user.userId },
      include: { trip_points: { select: { photo_s3_key: true } } }
    });

    if (!trip) {
      return res.status(404).json({ error: 'Wycieczka nie istnieje lub brak uprawnień.' });
    }

    await prisma.trips.delete({
      where: { id }
    });

    // Rekordy w bazie usuwają się kaskadowo, pliki w S3 trzeba usunąć osobno
    const keys = [trip.s3_key, ...trip.trip_points.map((p) => p.photo_s3_key)].filter(Boolean);
    await Promise.allSettled(
      keys.map((Key) =>
        s3Client.send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET_NAME, Key }))
      )
    );

    res.json({ message: 'Wycieczka oraz jej punkty zostały pomyślnie usunięte.' });
  } catch (error) {
    console.error('Błąd usuwania:', error);
    res.status(500).json({ error: 'Błąd podczas usuwania wycieczki.' });
  }
});

// 5. ZATWIERDZENIE WYKRYTEGO POSTOJU JAKO OFICJALNY PUNKT WYCIECZKI (POI)
router.post('/:id/confirm-stay-point', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, latitude, longitude, visited_at, description } = req.body;

    if (!name || !isValidCoordinate(Number(latitude), Number(longitude))) {
      return res.status(400).json({ error: 'Nazwa oraz poprawne współrzędne są wymagane.' });
    }

    const trip = await prisma.trips.findFirst({
      where: { id, user_id: req.user.userId }
    });

    if (!trip) {
      return res.status(404).json({ error: 'Nie znaleziono wycieczki.' });
    }

    const lastPoint = await prisma.trip_points.findFirst({
      where: { trip_id: id },
      orderBy: { order_index: 'desc' }
    });
    const nextIndex = (lastPoint?.order_index ?? -1) + 1;

    const createdPoint = await prisma.trip_points.create({
      data: {
        trip_id: id,
        name: String(name).slice(0, 255),
        latitude: Number(latitude),
        longitude: Number(longitude),
        visited_at: visited_at ? new Date(visited_at) : new Date(),
        description: description || null,
        is_confirmed: true,
        order_index: nextIndex
      }
    });

    res.status(201).json({
      message: 'Punkt postoju został pomyślnie zatwierdzony i zapisany.',
      point: createdPoint
    });
  } catch (error) {
    console.error('Błąd zatwierdzania punktu:', error);
    res.status(500).json({ error: 'Błąd serwera.' });
  }
});

// 6. EDYCJA PUNKTU TRASY (ZMIEŃ NAZWĘ, OPIS, STATUS)
router.patch('/points/:pointId', authenticateToken, async (req, res) => {
  try {
    const { pointId } = req.params;
    const { name, description, is_confirmed } = req.body;

    const point = await prisma.trip_points.findFirst({
      where: {
        id: pointId,
        trips: { user_id: req.user.userId }
      }
    });

    if (!point) {
      return res.status(404).json({ error: 'Punkt nie istnieje lub brak uprawnień.' });
    }

    const updated = await prisma.trip_points.update({
      where: { id: pointId },
      data: {
        ...(name !== undefined && { name }),
        ...(description !== undefined && { description }),
        ...(is_confirmed !== undefined && { is_confirmed })
      }
    });

    res.json({
      message: 'Punkt zaktualizowany pomyślnie.',
      point: updated
    });
  } catch (error) {
    console.error('Błąd aktualizacji punktu:', error);
    res.status(500).json({ error: 'Błąd serwera.' });
  }
});

// 7. ODRZUCENIE / USUNIĘCIE PUNKTU TRASY
router.delete('/points/:pointId', authenticateToken, async (req, res) => {
  try {
    const { pointId } = req.params;

    const point = await prisma.trip_points.findFirst({
      where: {
        id: pointId,
        trips: { user_id: req.user.userId }
      }
    });

    if (!point) {
      return res.status(404).json({ error: 'Punkt nie istnieje lub brak uprawnień.' });
    }

    await prisma.trip_points.delete({
      where: { id: pointId }
    });

    res.json({ message: 'Punkt został usunięty.' });
  } catch (error) {
    console.error('Błąd usuwania punktu:', error);
    res.status(500).json({ error: 'Błąd serwera.' });
  }
});

// 8. GENEROWANIE NARRACYJNEGO PODSUMOWANIA WYCIECZKI PRZEZ GEMINI LLM
router.post('/:id/generate-summary', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    const trip = await prisma.trips.findFirst({
      where: {
        id,
        user_id: req.user.userId
      },
      include: {
        trip_points: {
          orderBy: { order_index: 'asc' }
        }
      }
    });

    if (!trip) {
      return res.status(404).json({ error: 'Nie znaleziono wycieczki.' });
    }

    const confirmedPoints = trip.trip_points.filter((p) => p.is_confirmed);

    const summary = await generateTripSummary({
      title: trip.title,
      destination: trip.destination,
      startDate: trip.start_date,
      endDate: trip.end_date,
      confirmedPoints
    });

    res.json({
      tripId: trip.id,
      title: trip.title,
      confirmedPointsCount: confirmedPoints.length,
      summary
    });
  } catch (error) {
    console.error('Błąd generowania podsumowania LLM:', error);
    res.status(500).json({ error: 'Nie udało się wygenerować podsumowania przez model AI.' });
  }
});

// 9. UPLOAD ZDJĘCIA DO CHMURY S3 I PODPIĘCIE POD PUNKT POI
router.post('/points/:pointId/photo', authenticateToken, photoUpload.single('photo'), async (req, res) => {
  try {
    const { pointId } = req.params;
    if (!req.file) {
      return res.status(400).json({ error: 'Nie przesłano pliku zdjęcia.' });
    }

    const point = await prisma.trip_points.findFirst({
      where: {
        id: pointId,
        trips: { user_id: req.user.userId }
      }
    });

    if (!point) {
      return res.status(404).json({ error: 'Punkt nie istnieje lub brak uprawnień.' });
    }

    const safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    const s3Key = `photos/${req.user.userId}/${pointId}_${Date.now()}_${safeName}`;

    await s3Client.send(
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET_NAME,
        Key: s3Key,
        Body: req.file.buffer,
        ContentType: req.file.mimetype,
      })
    );

    // Poprzednie zdjęcie tego punktu przestaje być potrzebne
    if (point.photo_s3_key) {
      s3Client
        .send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET_NAME, Key: point.photo_s3_key }))
        .catch((err) => console.warn('Nie udało się usunąć starego zdjęcia z S3:', err.message));
    }

    const updatedPoint = await prisma.trip_points.update({
      where: { id: pointId },
      data: { photo_s3_key: s3Key },
    });

    res.json({
      message: 'Zdjęcie zapisane w chmurze S3.',
      point: updatedPoint,
    });
  } catch (error) {
    console.error('Błąd uploadu zdjęcia do S3:', error);
    res.status(500).json({ error: 'Nie udało się zapisać zdjęcia w chmurze S3.' });
  }
});

// 10. SERWOWANIE ZDJĘCIA Z CHMURY S3 (dla tagu <img> w przeglądarce)
router.get('/points/:pointId/photo', async (req, res) => {
  try {
    const { pointId } = req.params;
    const point = await prisma.trip_points.findUnique({
      where: { id: pointId },
      select: { photo_s3_key: true },
    });

    if (!point || !point.photo_s3_key) {
      return res.status(404).json({ error: 'Brak zdjęcia dla tego punktu.' });
    }

    const s3Response = await s3Client.send(
      new GetObjectCommand({
        Bucket: process.env.S3_BUCKET_NAME,
        Key: point.photo_s3_key,
      })
    );

    res.setHeader('Content-Type', s3Response.ContentType || 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    s3Response.Body.pipe(res);
  } catch (error) {
    console.error('Błąd pobierania zdjęcia z S3:', error);
    res.status(500).json({ error: 'Nie udało się pobrać zdjęcia z chmury.' });
  }
});


// 11. USUNIĘCIE ZDJĘCIA PUNKTU POI Z CHMURY S3 I BAZY
router.delete('/points/:pointId/photo', authenticateToken, async (req, res) => {
  try {
    const { pointId } = req.params;
    const point = await prisma.trip_points.findFirst({
      where: {
        id: pointId,
        trips: { user_id: req.user.userId },
      },
    });

    if (!point) {
      return res.status(404).json({ error: 'Punkt nie istnieje lub brak uprawnień.' });
    }

    if (point.photo_s3_key) {
      try {
        await s3Client.send(
          new DeleteObjectCommand({
            Bucket: process.env.S3_BUCKET_NAME,
            Key: point.photo_s3_key,
          })
        );
      } catch (s3Err) {
        console.warn('Nie udało się usunąć obiektu z S3 (usuwam referencję z bazy):', s3Err.message);
      }
    }

    const updatedPoint = await prisma.trip_points.update({
      where: { id: pointId },
      data: { photo_s3_key: null },
    });

    res.json({ message: 'Zdjęcie zostało usunięte.', point: updatedPoint });
  } catch (error) {
    console.error('Błąd usuwania zdjęcia:', error);
    res.status(500).json({ error: 'Nie udało się usunąć zdjęcia.' });
  }
});

module.exports = router;