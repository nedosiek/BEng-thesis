const { GoogleGenAI } = require('@google/genai');

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// Kolejność modeli w razie przeciążenia infrastruktury
const CANDIDATE_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash'
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Czas w polskiej strefie - serwer może działać w UTC, a użytkownik oczekuje czasu lokalnego
const TIME_FORMAT = { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' };

// Błędy chwilowe po stronie Google (503 UNAVAILABLE, 429 limit) - warto spróbować jeszcze raz
const isTransientError = (err) => /503|UNAVAILABLE|429|RESOURCE_EXHAUSTED|Timeout/i.test(String(err?.message || err));

// Wywołuje fn() i przy błędzie chwilowym ponawia z rosnącą przerwą (2 s, 4 s...)
async function withRetry(fn, attempts = 3) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isTransientError(err) || i === attempts - 1) break;
      await sleep(2000 * (i + 1));
    }
  }
  throw lastErr;
}

// Promise.race z timeoutem, który sprząta po sobie (inaczej timer wisi nawet po sukcesie)
function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timeout ${ms / 1000}s dla ${label}`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Generuje narracyjne podsumowanie trasy podróży z automatycznym ponawianiem (retry/backoff)
 */
async function generateTripSummary({ title, destination, startDate, endDate, confirmedPoints }) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('Brak GEMINI_API_KEY w pliku .env');
  }

  const pointsDescription = confirmedPoints.slice(0, 15).map((pt, i) => {
    const timeStr = pt.visited_at 
      ? new Date(pt.visited_at).toLocaleTimeString('pl-PL', TIME_FORMAT) 
      : 'brak';
    return `${i + 1}. ${pt.name} (${timeStr})${pt.description ? `: ${pt.description}` : ''}`;
  }).join('\n');

  const prompt = `
Jesteś inteligentnym towarzyszem podróży i miejskim kronikarzem.
Napisz krótkie, lekkie podsumowanie wycieczki (dziennik trasy) w języku polskim z perspektywy odkrywania miasta i spędzania czasu, a nie treningu sportowego.

Trasa: "${title}" (${destination}).
Czas: ${startDate ? new Date(startDate).toLocaleTimeString('pl-PL', TIME_FORMAT) : ''} - ${endDate ? new Date(endDate).toLocaleTimeString('pl-PL', TIME_FORMAT) : ''}.
Zarejestrowane postoje:
${pointsDescription || 'Trasa bez dłuższych przerw.'}

Zasady:
- Dokładnie 2 krótkie akapity relacji (max 100 słów łącznie).
- 2 zwięzłe punkty z wnioskami / rekomendacjami na przyszłość.
Napisz wyłącznie gotowy tekst bez wstępów typu "Oto podsumowanie:".
`;

  let lastError = null;

  for (const model of CANDIDATE_MODELS) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        console.log(`[Gemini] Próba: model=${model}, podejście=${attempt}...`);

        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents: prompt,
            config: { maxOutputTokens: 350, temperature: 0.7 }
          }),
          15000,
          model
        );
        console.log(`[Gemini] Sukces! Wygenerowano przez ${model}`);
        return response.text;

      } catch (err) {
        lastError = err;
        const msg = err.message || JSON.stringify(err);
        console.warn(`[Gemini] Błąd dla ${model} (próba ${attempt}):`, msg);

        if (msg.includes('503') || msg.includes('high demand') || msg.includes('UNAVAILABLE') || msg.includes('429')) {
          if (attempt === 1) {
            console.log('[Gemini] Wykryto przeciążenie serwera, czekam 1.5s przed ponowieniem...');
            await sleep(1500);
            continue;
          }
        }
        break;
      }
    }
  }

  throw new Error(`Nie udało się wygenerować podsumowania: ${lastError?.message}`);
}

// Bezpieczne zdjęcia zastępcze per kategoria, gdy Wiki i Wikimedia Commons nic nie zwrócą
const CATEGORY_FALLBACK_IMAGES = {
  Gastronomia: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=80',
  Kultura: 'https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?auto=format&fit=crop&w=800&q=80',
  Natura: 'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=800&q=80',
  Spacer: 'https://images.unsplash.com/photo-1477959858617-67f85cf4f1df?auto=format&fit=crop&w=800&q=80',
  Rozrywka: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=800&q=80',
  Default: 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?auto=format&fit=crop&w=800&q=80',
};

/**
 * Pobiera zdjęcie miejsca: Wikipedia PL -> Wikipedia EN -> Wikimedia Commons -> fallback kategorii
 */
async function fetchPlaceImage(query, category = 'Default') {
  const fetchWithTimeout = async (url) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'WayToTravelApp/1.0 (student-project)' },
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  const tryWiki = async (lang, q) => {
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      q
    )}&gsrlimit=1&prop=pageimages&format=json&pithumbsize=700`;
    const data = await fetchWithTimeout(url);
    const pages = data?.query?.pages;
    if (!pages) return null;
    return Object.values(pages)[0]?.thumbnail?.source || null;
  };

  const tryCommons = async (q) => {
    const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
      q
    )}&gsrlimit=2&prop=imageinfo&iiprop=url|mime&iiurlwidth=700&format=json`;
    const data = await fetchWithTimeout(url);
    const pages = data?.query?.pages;
    if (!pages) return null;
    for (const page of Object.values(pages)) {
      const info = page?.imageinfo?.[0];
      if (info?.mime?.startsWith('image/') && !info.mime.includes('svg')) {
        return info.thumburl || info.url || null;
      }
    }
    return null;
  };

  if (query) {
    const found =
      (await tryWiki('pl', query)) ||
      (await tryWiki('en', query)) ||
      (await tryCommons(query));
    if (found) return found;
  }

  return CATEGORY_FALLBACK_IMAGES[category] || CATEGORY_FALLBACK_IMAGES.Default;
}

/**
 * Generuje rozbudowany plan podróży (5-6 punktów/dzień, wskazówki, pula alternatyw, współrzędne i zdjęcia)
 */
async function generateTravelPlan({ destination, budget, days, preferences }) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('Brak GEMINI_API_KEY w pliku .env');
  }

  const prompt = `
Jesteś doświadczonym planistą podróży. Przygotuj szczegółowy, realistyczny plan wyjazdu w języku polskim.

Parametry użytkownika:
- Cel podróży: ${destination || 'Zaproponuj ciekawe miejsce w Europie'}
- Budżet całkowity: ${budget} PLN
- Liczba dni: ${days}
- Preferencje: ${preferences || 'zwiedzanie, lokalna kuchnia, spacer klimatycznymi uliczkami'}

Wymagania merytoryczne:
1. Każdy dzień w "timeline" MUSI zawierać ${days > 4 ? 'od 4 do 5' : 'od 4 do 6'} różnorodnych punktów ułożonych geograficznie jeden po drugim (nie tylko główne zabytki, ale też klimatyczne uliczki, pomniki, punkty widokowe, kawiarnie, ukryte zakątki i przerwy na jedzenie).
2. Dla miejsc, gdzie ma to sens (świątynie, muzea, punkty widokowe, lokalne zasady), dodaj zwięzłą, praktyczną wskazówkę w polu "tip" (np. ubiór, rezerwacja biletów, najlepsza pora dnia, zachowanie). Jeśli nie jest potrzebna, wpisz null.
3. W polu "recommendations" podaj 6 różnorodnych polecanych miejsc (zabytki, gastronomia, uliczki, natura).
4. W polu "alternatives" podaj 6 dodatkowych, ciekawych miejsc (pomniki, uliczki, muzea, knajpy, punkty widokowe), które użytkownik może dodać do planu lub podmienić za istniejące punkty.
5. Wszystkie pola "lat" i "lng" muszą być dokładnymi, prawdziwymi współrzędnymi GPS (liczby).

Zwróć WYŁĄCZNIE poprawny JSON (bez markdown \`\`\`json):
{
  "tripTitle": "Krótki, naturalny tytuł wyjazdu",
  "destination": "Miasto, Kraj",
  "summary": "2 konkretne zdania podsumowania wyjazdu",
  "estimatedTotalCost": "np. 1450 PLN",
  "budgetBreakdown": {
    "accommodation": "np. 600 PLN",
    "food": "np. 450 PLN",
    "attractions": "np. 200 PLN",
    "transport": "np. 200 PLN"
  },
  "recommendations": [
    {
      "name": "Nazwa miejsca",
      "category": "Kultura | Gastronomia | Natura | Spacer | Rozrywka",
      "estimatedCost": "np. 45 PLN lub Darmowe",
      "reason": "1 konkretne zdanie dlaczego warto",
      "lat": 50.0865,
      "lng": 14.4114
    }
  ],
  "alternatives": [
    {
      "title": "Nazwa alternatywnego miejsca / uliczki / pomnika",
      "category": "Kultura | Gastronomia | Natura | Spacer | Rozrywka",
      "description": "Krótki opis (1-2 zdania)",
      "cost": "np. Darmowe lub 35 PLN",
      "tip": "Opcjonalna wskazówka (czas/ubiór/zasady) lub null",
      "lat": 50.0890,
      "lng": 14.4050
    }
  ],
  "timeline": [
    {
      "day": 1,
      "theme": "Hasło przewodnie dnia",
      "activities": [
        {
          "time": "09:30",
          "title": "Nazwa miejsca / ulicy / pomnika",
          "category": "Kultura | Gastronomia | Natura | Spacer | Rozrywka",
          "description": "Konkretny opis (1-2 zdania)",
          "cost": "np. Darmowe",
          "tip": "Opcjonalna praktyczna wskazówka lub null",
          "lat": 50.0875,
          "lng": 14.4213
        }
      ]
    }
  ]
}
`;

  // Długość odpowiedzi rośnie z liczbą dni (7 dni ≈ 40 punktów w JSON-ie). Stały limit 4096 tokenów
  // ucinał JSON w połowie, a JSON.parse wtedy zawsze się wywalał. Do limitu wliczają się też tokeny "myślenia" modelu.
  const maxTokens = Math.min(6000 + days * 2500, 32000);
  const timeoutMs = 40000 + days * 10000;

  let lastError = null;

  for (const model of CANDIDATE_MODELS) {
    try {
      console.log(`[Gemini Planer] Próba: model=${model}...`);

      const response = await withRetry(() =>
        withTimeout(
          ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              maxOutputTokens: maxTokens,
              temperature: 0.7,
              responseMimeType: 'application/json',
            },
          }),
          timeoutMs,
          model
        )
      );
      const finishReason = response.candidates?.[0]?.finishReason;
      if (finishReason && finishReason !== 'STOP') {
        throw new Error(`Odpowiedź przerwana (finishReason=${finishReason}), prawdopodobnie za długa`);
      }
      const rawText = response.text.replace(/```json|```/g, '').trim();
      const parsedPlan = JSON.parse(rawText);

      // Równoległe dociągnięcie zdjęć z Wiki / Wikimedia Commons / fallbacku
      if (Array.isArray(parsedPlan.recommendations)) {
        const cityHint = parsedPlan.destination?.split(',')[0] || '';
        await Promise.all(
          parsedPlan.recommendations.map(async (rec) => {
            rec.imageUrl = await fetchPlaceImage(`${rec.name} ${cityHint}`, rec.category);
          })
        );
      }

      console.log(`[Gemini Planer] Sukces! Rozbudowany plan wygenerowany przez ${model}`);
      return parsedPlan;
    } catch (err) {
      lastError = err;
      console.warn(`[Gemini Planer] Błąd dla ${model}:`, err.message || err);
    }
  }

  throw new Error(`Nie udało się wygenerować planu podróży: ${lastError?.message}`);
}

/**
 * Wnioskowanie o odwiedzonych miejscach: dla każdego wykrytego postoju LLM dostaje
 * współrzędne, czas przyjazdu, czas trwania i adres z Nominatim, a zwraca
 * prawdopodobną nazwę miejsca oraz kategorię. Wszystkie postoje idą w jednym
 * zapytaniu, żeby ograniczyć liczbę wywołań API.
 * Zwraca tablicę { index, name, category }.
 */
async function suggestPlaceNames(stayPoints) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('Brak GEMINI_API_KEY w pliku .env');
  }

  const list = stayPoints.slice(0, 20).map((sp, index) => ({
    index,
    lat: Number(sp.latitude.toFixed(5)),
    lon: Number(sp.longitude.toFixed(5)),
    arrivedAt: sp.localArrivedAt,
    durationMinutes: sp.durationMinutes,
    address: sp.primaryAddress || sp.street || '',
  }));

  const prompt = `
Na podstawie współrzędnych GPS, godziny przyjazdu, czasu postoju i adresu wywnioskuj,
jakie miejsce mógł odwiedzić użytkownik (np. kawiarnia, muzeum, park, dworzec).
Jeśli nie da się tego rozsądnie ocenić, zostaw w polu "name" nazwę ulicy z adresu.
Nie zmyślaj nazw własnych, których nie ma w adresie ani nie wynikają z miejsca.

Postoje:
${JSON.stringify(list)}

Zwróć WYŁĄCZNIE tablicę JSON w formacie:
[{"index": 0, "name": "krótka nazwa miejsca", "category": "Kultura | Gastronomia | Natura | Spacer | Rozrywka | Transport | Inne"}]
`;

  for (const model of CANDIDATE_MODELS) {
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model,
          contents: prompt,
          config: { maxOutputTokens: 1024, temperature: 0.2, responseMimeType: 'application/json' },
        }),
        20000,
        model
      );
      const parsed = JSON.parse(response.text.replace(/```json|```/g, '').trim());
      if (Array.isArray(parsed)) return parsed;
    } catch (err) {
      console.warn(`[Gemini Miejsca] Błąd dla ${model}:`, err.message || err);
    }
  }
  throw new Error('Żaden model nie zwrócił poprawnych nazw miejsc.');
}

module.exports = { generateTripSummary, generateTravelPlan, suggestPlaceNames };