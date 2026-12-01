// Godzina i minuta w czasie polskim (backend zwraca daty w ISO/UTC)
export const formatTime = (iso) =>
  iso
    ? new Date(iso).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' })
    : '';

// Dodaje tag do listy preferencji rozdzielanej przecinkami albo go usuwa, jeśli już jest
export function toggleTagInList(preferences, tag) {
  const current = preferences.split(',').map((s) => s.trim()).filter(Boolean);
  return current.includes(tag)
    ? current.filter((t) => t !== tag).join(', ')
    : [...current, tag].join(', ');
}
