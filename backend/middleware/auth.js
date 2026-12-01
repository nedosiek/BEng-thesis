const jwt = require('jsonwebtoken');

// JWT musi pochodzić ze zmiennych środowiskowych (plik .env)
// Zamiast domyślnej wartości w kodzie - od razu zatrzymać serwer
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('Brak JWT_SECRET w pliku .env - ustaw długi, losowy ciąg znaków.');
}

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  // Oczekiwany format nagłówka: "Bearer <TOKEN>"
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Brak tokena uwierzytelniającego (odmowa dostępu).' });
  }

  jwt.verify(token, JWT_SECRET, (err, payload) => {
    if (err) {
      return res.status(403).json({ error: 'Nieprawidłowy lub przedawniony token.' });
    }
    req.user = payload; // payload z logowania: { userId, email }
    next();
  });
}

module.exports = authenticateToken;
module.exports.JWT_SECRET = JWT_SECRET;
