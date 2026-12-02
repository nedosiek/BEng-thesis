// Diagnostyka: sprawdza, które modele Gemini odpowiadają na KRÓTKIE zapytanie z Twoim kluczem.
// Użycie (w folderze backend): node scripts/test_gemini.js
require('dotenv').config();
const { GoogleGenAI } = require('@google/genai');

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const MODELS = [
  'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.5-flash',
  'gemini-3.6-flash', 'gemini-3.7-flash', 'gemini-3.8-flash',
  'gemini-2.5-flash', 'gemini-2.5-flash-lite',
];

(async () => {
  if (!process.env.GEMINI_API_KEY) return console.log('Brak GEMINI_API_KEY w .env');
  for (const model of MODELS) {
    const t0 = Date.now();
    try {
      const r = await ai.models.generateContent({ model, contents: 'Odpowiedz jednym słowem: Warszawa czy Kraków to stolica Polski?' });
      console.log(`OK    ${model} (${Date.now() - t0} ms): ${r.text.trim().slice(0, 40)}`);
    } catch (e) {
      let msg = String(e.message || e);
      try { const j = JSON.parse(msg); msg = `${j.error.code} ${j.error.status}`; } catch {}
      console.log(`BŁĄD  ${model} (${Date.now() - t0} ms): ${msg.slice(0, 80)}`);
    }
  }
})();