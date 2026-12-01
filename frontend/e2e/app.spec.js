import { test, expect } from '@playwright/test';

// Unikalne konto testowe dla każdego uruchomienia testów E2E
const testEmail = `e2e_${Date.now()}@pwr.edu.pl`;
const testPassword = 'TestPassword123!';
const testName = 'Tester E2E';

// Minimalny, poprawny plik GPX z 3 punktami we Wrocławiu
const sampleGpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="WayToTravel-E2E">
  <trk>
    <name>Trasa E2E Wrocław</name>
    <trkseg>
      <trkpt lat="51.1079" lon="17.0385"><time>2026-10-30T10:00:00Z</time></trkpt>
      <trkpt lat="51.1082" lon="17.0390"><time>2026-10-30T10:20:00Z</time></trkpt>
      <trkpt lat="51.1105" lon="17.0420"><time>2026-10-30T10:35:00Z</time></trkpt>
    </trkseg>
  </trk>
</gpx>`;

test.describe.serial('WayToTravel — Testy funkcjonalne E2E', () => {
  test('1. Rejestracja nowego użytkownika i wejście do aplikacji', async ({ page }) => {
    await page.goto('/');

    // Przełączenie na zakładkę Rejestracja
    await page.getByRole('button', { name: /rejestracja/i }).click();

    // Wypełnienie formularza
    const nameInput = page.locator('input[type="text"]').first();
    if (await nameInput.isVisible()) {
      await nameInput.fill(testName);
    }
    await page.locator('input[type="email"]').fill(testEmail);
    await page.locator('input[type="password"]').fill(testPassword);

    await page.locator('button[type="submit"]').click();

    // Po rejestracji powinna pojawić się nawigacja i przycisk wylogowania
    await expect(page.getByRole('button', { name: /wyloguj/i })).toBeVisible();
  });

  test('2. Logowanie, nawigacja po zakładkach i renderowanie mapy', async ({ page }) => {
    await page.goto('/');

    await page.locator('input[type="email"]').fill(testEmail);
    await page.locator('input[type="password"]').fill(testPassword);
    await page.locator('button[type="submit"]').click();

    await expect(page.getByRole('button', { name: /wyloguj/i })).toBeVisible();

    // Przejście do zakładki Moje Trasy
    await page.getByRole('button', { name: /moje trasy/i }).click();
    await expect(page.locator('.leaflet-container').first()).toBeVisible();

    // Przejście do Mapy Świata (jeśli dostępna w pasku nawigacji)
    const worldMapBtn = page.getByRole('button', { name: /mapa świata|świat/i });
    if (await worldMapBtn.isVisible()) {
      await worldMapBtn.click();
      await expect(page.locator('.leaflet-container').first()).toBeVisible();
    }
  });

  test('3. Import pliku GPX przez formularz i weryfikacja trasy na mapie', async ({ page }) => {
    await page.goto('/');

    await page.locator('input[type="email"]').fill(testEmail);
    await page.locator('input[type="password"]').fill(testPassword);
    await page.locator('button[type="submit"]').click();

    await page.getByRole('button', { name: /moje trasy/i }).click();

    // Otwarcie formularza uploadu GPX
    await page.getByRole('button', { name: /dodaj gpx|wgraj gpx/i }).click();

    const textInputs = page.locator('form input[type="text"]');
    await textInputs.nth(0).fill('Trasa Testowa E2E');
    await textInputs.nth(1).fill('Wrocław');

    await page.locator('input[type="file"][accept=".gpx"]').setInputFiles({
      name: 'test-e2e.gpx',
      mimeType: 'application/gpx+xml',
      buffer: Buffer.from(sampleGpx, 'utf-8'),
    });

    await page.locator('form button[type="submit"]').click();

    // Weryfikacja, że nowa trasa pojawiła się na liście rozwijanej
    await expect(page.locator('select')).toContainText('Trasa Testowa E2E', { timeout: 15_000 });
    await expect(page.locator('.leaflet-container').first()).toBeVisible();
  });

  test('4. Moduł Planera AI — generowanie planu podróży', async ({ page }) => {
    test.setTimeout(60_000); // Gemini może potrzebować kilku-kilkunastu sekund
    await page.goto('/');

    await page.locator('input[type="email"]').fill(testEmail);
    await page.locator('input[type="password"]').fill(testPassword);
    await page.locator('button[type="submit"]').click();

    // Wybór gotowego szablonu (Praga) lub wypełnienie pól
    const presetBtn = page.getByRole('button', { name: /praga/i }).first();
    if (await presetBtn.isVisible()) {
      await presetBtn.click();
    }

    await page.locator('form button[type="submit"]').click();

    // Oczekiwanie na wyrenderowanie harmonogramu (Dzień 1)
    await expect(page.getByText(/dzień 1/i).first()).toBeVisible({ timeout: 45_000 });
  });

  test('5. Wylogowanie i blokada dostępu do panelu', async ({ page }) => {
    await page.goto('/');

    await page.locator('input[type="email"]').fill(testEmail);
    await page.locator('input[type="password"]').fill(testPassword);
    await page.locator('button[type="submit"]').click();

    const logoutBtn = page.getByRole('button', { name: /wyloguj/i });
    await expect(logoutBtn).toBeVisible();
    await logoutBtn.click();

    // Powrót na ekran logowania
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(logoutBtn).not.toBeVisible();
  });
});