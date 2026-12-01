import { useState, useEffect, useMemo } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  useMap,
} from 'react-leaflet';
import {
  Search,
  Wallet,
  Calendar,
  MapPin,
  Bed,
  Utensils,
  Ticket,
  Bus,
  Clock,
  Loader2,
  AlertCircle,
  Map as MapIcon,
  Info,
  Plus,
  Trash2,
  Save,
  Check,
} from 'lucide-react';
import api from '../api';
import '../leafletIconFix';
import { toggleTagInList } from '../utils/format';

const QUICK_TAGS = [
  'Lokalna kuchnia',
  'Zabytki i pomniki',
  'Klimatyczne uliczki',
  'Natura i widoki',
  'Budżetowo',
  'Kawiarnie',
];

const QUICK_PRESETS = [
  { label: 'Praga • 3 dni • 1500 zł', destination: 'Praga', budget: 1500, days: 3, preferences: 'lokalna kuchnia, zabytki, klimatyczne uliczki, zwiedzanie pieszo' },
  { label: 'Rzym • 4 dni • 2800 zł', destination: 'Rzym', budget: 2800, days: 4, preferences: 'historia, włoska kuchnia, pomniki i place, pieszo' },
  { label: 'Zaskocz mnie • 2 dni • 1000 zł', destination: '', budget: 1000, days: 2, preferences: 'tani city break w Europie, ładne uliczki' },
];

function FitPlanBounds({ positions }) {
  const map = useMap();
  useEffect(() => {
    const timer = setTimeout(() => map.invalidateSize(), 150);
    if (positions && positions.length > 0) {
      map.fitBounds(positions, { padding: [45, 45], maxZoom: 15 });
    }
    return () => clearTimeout(timer);
  }, [positions, map]);
  return null;
}

export default function PlannerTab({ onLogout }) {
  const [destination, setDestination] = useState('');
  const [budget, setBudget] = useState('1500');
  const [days, setDays] = useState('3');
  const [preferences, setPreferences] = useState('');
  const [plan, setPlan] = useState(null);
  const [activeDay, setActiveDay] = useState('all');
  const [addTargetDay, setAddTargetDay] = useState(1);
  const [streetRoute, setStreetRoute] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const toggleTag = (tag) => {
    setPreferences(toggleTagInList(preferences, tag));
  };

  const applyPreset = (preset) => {
    setDestination(preset.destination);
    setBudget(String(preset.budget));
    setDays(String(preset.days));
    setPreferences(preset.preferences);
  };

  const handleGeneratePlan = async (e) => {
    e.preventDefault();
    if (!budget || !days) {
      setError('Podaj budżet oraz liczbę dni.');
      return;
    }

    setLoading(true);
    setError(null);
    setActiveDay('all');
    setAddTargetDay(1);
    setStreetRoute([]);
    setSaved(false);

    try {
      const res = await api.post('/trips/plan', {
        destination: destination.trim(),
        budget: Number(budget),
        days: Number(days),
        preferences: preferences.trim(),
      });
      setPlan(res.data);
    } catch (err) {
      if (err.response?.status === 401 || err.response?.status === 403) {
        onLogout();
        return;
      }
      setError(
        err.response?.data?.error ||
        'Nie udało się wygenerować planu podróży. Spróbuj ponownie.'
      );
    } finally {
      setLoading(false);
    }
  };

  // Zapis aktualnego planu (po ewentualnych edycjach) jako wycieczki w bazie
  const handleSavePlan = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.post('/trips/save-plan', { plan });
      setSaved(true);
    } catch (err) {
      if (err.response?.status === 401 || err.response?.status === 403) {
        onLogout();
        return;
      }
      setError(err.response?.data?.error || 'Nie udało się zapisać planu.');
    } finally {
      setSaving(false);
    }
  };

  // Usuwanie punktu z danego dnia (przenosi go do alternatyw, żeby można było cofnąć)
  const handleRemoveActivity = (dayNum, actIndex) => {
    setSaved(false);
    setPlan((prev) => {
      if (!prev) return prev;
      let removedItem = null;
      const updatedTimeline = prev.timeline.map((d) => {
        if (d.day !== dayNum) return d;
        removedItem = d.activities[actIndex];
        return {
          ...d,
          activities: d.activities.filter((_, idx) => idx !== actIndex),
        };
      });
      const updatedAlternatives = removedItem
        ? [removedItem, ...(prev.alternatives || [])]
        : prev.alternatives || [];

      return { ...prev, timeline: updatedTimeline, alternatives: updatedAlternatives };
    });
  };

  // Dodanie wybranej alternatywy do wybranego dnia planu
  const handleAddAlternative = (altIndex, targetDayNum) => {
    setSaved(false);
    setPlan((prev) => {
      if (!prev || !prev.alternatives?.[altIndex]) return prev;
      const alt = prev.alternatives[altIndex];

      const updatedTimeline = prev.timeline.map((d) => {
        if (d.day !== targetDayNum) return d;
        const newActivity = {
          time: 'Dodatkowy',
          title: alt.title,
          category: alt.category || 'Spacer',
          description: alt.description,
          cost: alt.cost || 'Darmowe',
          tip: alt.tip || null,
          lat: alt.lat,
          lng: alt.lng,
        };
        return { ...d, activities: [...(d.activities || []), newActivity] };
      });

      const updatedAlternatives = prev.alternatives.filter((_, idx) => idx !== altIndex);
      return { ...prev, timeline: updatedTimeline, alternatives: updatedAlternatives };
    });
  };

  const visibleTimeline = useMemo(
    () => plan?.timeline?.filter((d) => activeDay === 'all' || d.day === activeDay) || [],
    [plan, activeDay]
  );

  const mapActivities = useMemo(
    () =>
      visibleTimeline.flatMap((d) =>
        (d.activities || [])
          .filter(
            (a) =>
              typeof a.lat === 'number' &&
              typeof a.lng === 'number' &&
              !isNaN(a.lat) &&
              !isNaN(a.lng)
          )
          .map((a) => ({ ...a, day: d.day }))
      ),
    [visibleTimeline]
  );

  const activityPositions = useMemo(
    () => mapActivities.map((a) => [a.lat, a.lng]),
    [mapActivities]
  );

  // Wyznaczanie realnej trasy pieszej po uliczkach przez publiczne API OSRM
  useEffect(() => {
    if (mapActivities.length < 2) {
      setStreetRoute([]);
      return;
    }

    const controller = new AbortController();
    const coords = mapActivities.map((a) => `${a.lng},${a.lat}`).join(';');
    const url = `https://router.project-osrm.org/route/v1/foot/${coords}?overview=full&geometries=geojson`;

    fetch(url, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const geoCoords = data?.routes?.[0]?.geometry?.coordinates;
        if (Array.isArray(geoCoords) && geoCoords.length > 0) {
          setStreetRoute(geoCoords.map(([lng, lat]) => [lat, lng]));
        } else {
          setStreetRoute(activityPositions);
        }
      })
      .catch(() => {
        setStreetRoute(activityPositions);
      });

    return () => controller.abort();
  }, [mapActivities, activityPositions]);

  return (
    <div className="flex-1 pb-16">
      {/* Granatowy nagłówek */}
      <section className="bg-[#003580] text-white pt-8 pb-20 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto">
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">
            Zaplanuj swoją kolejną podróż
          </h1>
          <p className="text-blue-100 text-sm sm:text-base mt-1.5">
            Wpisz budżet, czas trwania i preferencje — dostaniesz gotową trasę z możliwością edycji.
          </p>
        </div>
      </section>

      {/* Pasek wyszukiwania */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 -mt-12 relative z-20">
        <form
          onSubmit={handleGeneratePlan}
          className="bg-white rounded-xl shadow-lg border-2 border-[#febb02] p-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-4">
              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                Kierunek (opcjonalnie)
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-[#003580] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="np. Praga, Lizbona lub puste"
                  className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-[#003580]"
                />
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                Budżet (PLN)
              </label>
              <div className="relative">
                <Wallet className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="number"
                  min="100"
                  step="50"
                  required
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-[#003580]"
                />
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                Liczba dni
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-sky-600 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="number"
                  min="1"
                  max="7"
                  required
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-[#003580]"
                />
              </div>
            </div>

            <div className="md:col-span-4">
              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                Preferencje
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={preferences}
                  onChange={(e) => setPreferences(e.target.value)}
                  placeholder="np. uliczki, kuchnia, muzea"
                  className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-[#003580]"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="shrink-0 px-5 py-2.5 bg-[#006ce4] hover:bg-[#0057b8] disabled:opacity-60 text-white font-bold text-sm rounded-lg transition flex items-center gap-2"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span>{loading ? 'Szukam...' : 'Szukaj'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
            {QUICK_TAGS.map((tag) => {
              const active = preferences.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition border ${
                    active
                      ? 'bg-[#003580] border-[#003580] text-white'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </form>

        {error && (
          <div className="mt-4 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Wyniki */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 mt-8">
        {loading && (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
            <Loader2 className="w-8 h-8 text-[#006ce4] animate-spin mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-800">
              Przygotowywanie planu, zdjęć i trasy spacerowej...
            </p>
          </div>
        )}

        {!loading && !plan && (
          <div>
            <h2 className="text-base font-bold text-slate-800 mb-3">Popularne kierunki</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {QUICK_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="text-left bg-white hover:border-[#006ce4] border border-slate-200 rounded-xl p-4 transition"
                >
                  <h3 className="font-bold text-slate-900 text-sm">{preset.label}</h3>
                  <p className="text-xs text-slate-500 mt-1 line-clamp-2">{preset.preferences}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {!loading && plan && (
          <div className="space-y-8">
            {/* Nagłówek planu */}
            <div className="bg-white rounded-xl border border-slate-200 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  {plan.destination}
                </p>
                <h2 className="text-2xl font-extrabold text-slate-900 mt-1">{plan.tripTitle}</h2>
                <p className="text-sm text-slate-600 mt-1.5 max-w-3xl">{plan.summary}</p>
              </div>
              <div className="shrink-0 flex flex-col gap-2">
                <div className="bg-slate-50 border border-slate-200 rounded-xl px-5 py-3 text-left md:text-right">
                  <span className="block text-[11px] uppercase font-semibold text-slate-500">
                    Szacowany koszt
                  </span>
                  <span className="block text-xl font-extrabold text-[#003580]">
                    {plan.estimatedTotalCost}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleSavePlan}
                  disabled={saving || saved}
                  className="py-2 px-4 bg-[#003580] hover:bg-[#00265c] disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition flex items-center justify-center gap-2"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : saved ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{saved ? 'Plan zapisany' : 'Zapisz plan'}</span>
                </button>
              </div>
            </div>

            {/* Budżet */}
            {plan.budgetBreakdown && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { label: 'Noclegi', val: plan.budgetBreakdown.accommodation, icon: Bed },
                  { label: 'Jedzenie', val: plan.budgetBreakdown.food, icon: Utensils },
                  { label: 'Atrakcje', val: plan.budgetBreakdown.attractions, icon: Ticket },
                  { label: 'Transport', val: plan.budgetBreakdown.transport, icon: Bus },
                ].map(({ label, val, icon: Icon }) => (
                  <div
                    key={label}
                    className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3"
                  >
                    <div className="w-9 h-9 rounded-lg bg-slate-100 text-[#003580] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-xs text-slate-500 block">{label}</span>
                      <span className="text-sm font-bold text-slate-900">{val}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Polecane miejsca ze zdjęciami */}
            {plan.recommendations?.length > 0 && (
              <div>
                <h3 className="text-lg font-bold text-slate-900 mb-3">Polecane miejsca</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {plan.recommendations.map((rec, idx) => (
                    <div
                      key={idx}
                      className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col"
                    >
                      <div className="h-40 bg-slate-200 relative overflow-hidden">
                        <img
                          src={rec.imageUrl}
                          alt={rec.name}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                        <span className="absolute top-2.5 left-2.5 text-[11px] font-semibold px-2 py-0.5 rounded bg-white/95 text-slate-800">
                          {rec.category}
                        </span>
                        <span className="absolute top-2.5 right-2.5 text-[11px] font-bold px-2 py-0.5 rounded bg-[#003580]/90 text-white">
                          {rec.estimatedCost}
                        </span>
                      </div>
                      <div className="p-4 flex-1">
                        <h4 className="font-bold text-slate-900 text-sm">{rec.name}</h4>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">{rec.reason}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Mapa z trasą pieszą po uliczkach (OSRM) */}
            {activityPositions.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <MapIcon className="w-5 h-5 text-[#003580]" />
                    Mapa trasy spacerowej
                  </h3>
                  <span className="text-xs text-slate-500">
                    {activeDay === 'all' ? 'Wszystkie dni' : `Dzień ${activeDay}`} ({mapActivities.length} pkt)
                  </span>
                </div>

                <div className="h-[380px] w-full rounded-xl overflow-hidden border border-slate-200 relative z-0">
                  <MapContainer
                    center={activityPositions[0]}
                    zoom={14}
                    style={{ height: '100%', width: '100%' }}
                  >
                    <TileLayer
                      attribution='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />
                    <FitPlanBounds positions={activityPositions} />

                    {streetRoute.length > 1 && (
                      <Polyline
                        positions={streetRoute}
                        color="#006ce4"
                        weight={4}
                        opacity={0.9}
                      />
                    )}

                    {mapActivities.map((act, idx) => (
                      <Marker key={`act-${act.day}-${idx}`} position={[act.lat, act.lng]}>
                        <Popup>
                          <div className="text-slate-900 text-xs max-w-[210px]">
                            <span className="inline-block text-[10px] font-bold text-white bg-[#003580] px-1.5 py-0.5 rounded mb-1">
                              Dzień {act.day} • {act.time}
                            </span>
                            <strong className="block text-sm font-bold">{act.title}</strong>
                            <p className="mt-1 text-slate-600">{act.description}</p>
                            {act.tip && (
                              <p className="mt-1 text-[11px] text-amber-800 bg-amber-50 p-1.5 rounded">
                                {act.tip}
                              </p>
                            )}
                          </div>
                        </Popup>
                      </Marker>
                    ))}
                  </MapContainer>
                </div>
              </div>
            )}

            {/* Harmonogram z możliwością usuwania punktów */}
            {plan.timeline?.length > 0 && (
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <h3 className="text-lg font-bold text-slate-900">Plan dzień po dniu</h3>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setActiveDay('all')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                        activeDay === 'all'
                          ? 'bg-[#003580] text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Wszystkie dni
                    </button>
                    {plan.timeline.map((d) => (
                      <button
                        key={d.day}
                        type="button"
                        onClick={() => {
                          setActiveDay(d.day);
                          setAddTargetDay(d.day);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                          activeDay === d.day
                            ? 'bg-[#003580] text-white'
                            : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        Dzień {d.day}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-5">
                  {visibleTimeline.map((dayItem) => (
                    <div
                      key={dayItem.day}
                      className="bg-white rounded-xl border border-slate-200 overflow-hidden"
                    >
                      <div className="bg-slate-50 border-b border-slate-200 px-5 py-3.5 flex items-center gap-3">
                        <span className="px-2.5 py-0.5 rounded bg-[#003580] text-white text-xs font-bold">
                          Dzień {dayItem.day}
                        </span>
                        <h4 className="font-bold text-slate-900 text-sm">{dayItem.theme}</h4>
                      </div>

                      <div className="divide-y divide-slate-100">
                        {dayItem.activities?.length === 0 ? (
                          <p className="p-5 text-xs text-slate-400">
                            Brak punktów w tym dniu. Dodaj coś z propozycji poniżej.
                          </p>
                        ) : (
                          dayItem.activities?.map((act, aIdx) => (
                            <div
                              key={aIdx}
                              className="p-4 sm:px-5 flex items-start justify-between gap-4 hover:bg-slate-50/50 transition"
                            >
                              <div className="space-y-1 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#003580] bg-blue-50 px-2 py-0.5 rounded">
                                    <Clock className="w-3 h-3" />
                                    {act.time}
                                  </span>
                                  <h5 className="font-bold text-slate-900 text-sm">{act.title}</h5>
                                  {act.category && (
                                    <span className="text-[11px] text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                                      {act.category}
                                    </span>
                                  )}
                                  {act.cost && (
                                    <span className="text-xs font-semibold text-emerald-700">
                                      {act.cost}
                                    </span>
                                  )}
                                </div>

                                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                                  {act.description}
                                </p>

                                {act.tip && (
                                  <div className="mt-1.5 inline-flex items-start gap-1.5 text-xs text-amber-900 bg-amber-50 border border-amber-200/80 px-2.5 py-1.5 rounded-lg">
                                    <Info className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                                    <span>{act.tip}</span>
                                  </div>
                                )}
                              </div>

                              <button
                                type="button"
                                title="Usuń z planu (przenieś do alternatyw)"
                                onClick={() => handleRemoveActivity(dayItem.day, aIdx)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition shrink-0"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Pula alternatyw do modyfikacji planu */}
            {plan.alternatives?.length > 0 && (
              <div className="pt-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                  <h3 className="text-lg font-bold text-slate-900">
                    Inne miejsca i uliczki do dodania ({plan.alternatives.length})
                  </h3>

                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-slate-500">Dodaj do:</span>
                    <select
                      value={addTargetDay}
                      onChange={(e) => setAddTargetDay(Number(e.target.value))}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold text-slate-800"
                    >
                      {plan.timeline?.map((d) => (
                        <option key={d.day} value={d.day}>
                          Dzień {d.day}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {plan.alternatives.map((alt, idx) => (
                    <div
                      key={idx}
                      className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                            {alt.category || 'Miejsce'}
                          </span>
                          <span className="text-xs font-bold text-emerald-700">
                            {alt.cost || 'Darmowe'}
                          </span>
                        </div>
                        <h4 className="font-bold text-slate-900 text-sm">{alt.title}</h4>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                          {alt.description}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleAddAlternative(idx, addTargetDay)}
                        className="w-full py-1.5 px-3 bg-slate-100 hover:bg-[#003580] hover:text-white text-slate-800 text-xs font-semibold rounded-lg transition flex items-center justify-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Dodaj do Dnia {addTargetDay}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}