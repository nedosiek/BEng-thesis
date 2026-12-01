require('dotenv').config();

const express = require('express');
const cors = require('cors');
const multer = require('multer');

const prisma = require('./db');
const authRoutes = require('./routes/auth');
const tripRoutes = require('./routes/trips');
const authenticateToken = require('./middleware/auth');
const { parseGpx } = require('./utils/gpx');
const { calculateDistance } = require('./utils/geo');

const app = express();
const PORT = process.env.PORT || 5000;

// Dozwolone źródło żądań (frontend). Domyślnie lokalny serwer Vite.
app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:5173' }));
app.use(express.json());

app.use('/api/auth', authRoutes);
app.use('/api/trips', tripRoutes);

// Przykładowa trasa chroniona tokenem JWT
app.get('/api/auth/me', authenticateToken, (req, res) => {
  res.json({ message: 'Dostęp autoryzowany', currentUser: req.user });
});

// Plik GPX trzymamy tylko w pamięci RAM na czas parsowania
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

// Endpoint testowy bazy danych
app.get('/api/test-db', async (req, res) => {
  try {
    const userCount = await prisma.users.count();
    res.json({ status: 'ok', totalUsers: userCount });
  } catch (error) {
    console.error('Błąd bazy danych:', error);
    res.status(500).json({ error: 'Brak połączenia z bazą danych.' });
  }
});

// Podgląd statystyk pliku GPX bez zapisu do bazy (przydatne przy debugowaniu parsera)
app.post('/api/gps/parse', authenticateToken, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Nie przesłano żadnego pliku.' });
    }

    const points = await parseGpx(req.file.buffer.toString('utf-8'));

    let totalDistanceMeters = 0;
    for (let i = 1; i < points.length; i++) {
      totalDistanceMeters += calculateDistance(
        points[i - 1].lat, points[i - 1].lon, points[i].lat, points[i].lon
      );
    }

    res.json({
      message: 'Plik GPX przetworzony pomyślnie',
      totalPoints: points.length,
      totalDistanceKm: (totalDistanceMeters / 1000).toFixed(2),
      startTime: points[0].time,
      endTime: points[points.length - 1].time,
      samplePoints: points.slice(0, 5)
    });
  } catch (error) {
    if (error.userMessage) {
      return res.status(400).json({ error: error.userMessage });
    }
    console.error('Błąd parsowania:', error);
    res.status(500).json({ error: 'Wystąpił błąd podczas parsowania pliku GPX.' });
  }
});

// Obsługa błędów z multera (zbyt duży plik, zły typ pliku) - bez tego Express zwraca 500 z HTML-em
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError || err.message?.startsWith('Dozwolone są')) {
    return res.status(400).json({ error: err.message });
  }
  console.error('Nieobsłużony błąd:', err);
  res.status(500).json({ error: 'Błąd serwera.' });
});

if (require.main === module) {
  app.listen(PORT, () => console.log(`Serwer działa na porcie ${PORT}`));
}

module.exports = app;
