import { describe, it, expect } from 'vitest';
import { formatTime, toggleTagInList } from './format';

describe('formatTime', () => {
  it('zwraca pusty napis dla braku daty', () => {
    expect(formatTime(null)).toBe('');
  });

  it('przelicza UTC na czas polski (zima = UTC+1)', () => {
    expect(formatTime('2026-12-01T09:30:00Z')).toBe('10:30');
  });

  it('uwzględnia czas letni (UTC+2)', () => {
    expect(formatTime('2026-07-01T09:30:00Z')).toBe('11:30');
  });
});

describe('toggleTagInList', () => {
  it('dodaje tag do pustej listy', () => {
    expect(toggleTagInList('', 'Kawiarnie')).toBe('Kawiarnie');
  });

  it('dodaje kolejny tag po przecinku', () => {
    expect(toggleTagInList('muzea', 'Kawiarnie')).toBe('muzea, Kawiarnie');
  });

  it('usuwa tag, który już jest na liście', () => {
    expect(toggleTagInList('muzea, Kawiarnie', 'Kawiarnie')).toBe('muzea');
  });
});
