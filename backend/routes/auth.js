const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const prisma = require('../db');
const authenticateToken = require('../middleware/auth');
const { JWT_SECRET } = authenticateToken;

const router = express.Router();

const MIN_PASSWORD_LENGTH = 6;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// 1. REJESTRACJA
router.post('/register', async (req, res) => {
  try {
    const { password, name } = req.body;
    // E-mail zapisujemy małymi literami, żeby jan@x.pl i Jan@x.pl nie były dwoma kontami
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    if (!email || !password) {
      return res.status(400).json({ error: 'Email oraz hasło są wymagane.' });
    }
    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ error: 'Podaj poprawny adres email.' });
    }
    if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({ error: `Hasło musi mieć minimum ${MIN_PASSWORD_LENGTH} znaków.` });
    }

    // Sprawdzenie, czy użytkownik już istnieje
    const existingUser = await prisma.users.findUnique({
      where: { email }
    });

    if (existingUser) {
      return res.status(409).json({ error: 'Użytkownik o podanym adresie email już istnieje.' });
    }

    // Hashowanie hasła (koszt obliczeniowy 10)
    const saltRounds = 10;
    const password_hash = await bcrypt.hash(password, saltRounds);

    // Zapis do bazy danych PostgreSQL
    const newUser = await prisma.users.create({
      data: {
        email,
        name: typeof name === 'string' && name.trim() ? name.trim().slice(0, 100) : null,
        password_hash
      },
      select: {
        id: true,
        email: true,
        name: true,
        created_at: true
      }
    });

    res.status(201).json({
      message: 'Użytkownik zarejestrowany pomyślnie.',
      user: newUser
    });
  } catch (error) {
    console.error('Błąd rejestracji:', error);
    res.status(500).json({ error: 'Wystąpił błąd serwera podczas rejestracji.' });
  }
});

// 2. LOGOWANIE
router.post('/login', async (req, res) => {
  try {
    const { password } = req.body;
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    if (!email || !password) {
      return res.status(400).json({ error: 'Podaj email i hasło.' });
    }

    // Wyszukanie użytkownika w bazie
    const user = await prisma.users.findUnique({
      where: { email }
    });

    if (!user) {
      return res.status(401).json({ error: 'Nieprawidłowy login lub hasło.' });
    }

    // Weryfikacja hasła
    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Nieprawidłowy login lub hasło.' });
    }

    // Wygenerowanie tokena JWT ważnego np. 7 dni
    const token = jwt.sign(
      { userId: user.id, email: user.email },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      message: 'Zalogowano pomyślnie.',
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name
      }
    });
  } catch (error) {
    console.error('Błąd logowania:', error);
    res.status(500).json({ error: 'Wystąpił błąd serwera podczas logowania.' });
  }
});

// 3. ZMIANA HASŁA ZALOGOWANEGO UŻYTKOWNIKA
router.post('/change-password', authenticateToken, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword || newPassword.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({ error: `Nowe hasło musi mieć minimum ${MIN_PASSWORD_LENGTH} znaków.` });
    }

    const user = await prisma.users.findUnique({ where: { id: req.user.userId } });
    if (!user) {
      return res.status(404).json({ error: 'Nie znaleziono użytkownika.' });
    }

    const valid = await bcrypt.compare(currentPassword, user.password_hash);
    if (!valid) {
      return res.status(400).json({ error: 'Obecne hasło jest nieprawidłowe.' });
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await prisma.users.update({
      where: { id: user.id },
      data: { password_hash: newHash },
    });

    res.json({ message: 'Hasło zostało pomyślnie zmienione.' });
  } catch (error) {
    console.error('Błąd zmiany hasła:', error);
    res.status(500).json({ error: 'Nie udało się zmienić hasła.' });
  }
});

module.exports = router;