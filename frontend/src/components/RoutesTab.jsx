import { useState, useEffect, useCallback, useRef } from 'react';
import {
  MapContainer,
  TileLayer,
  Polyline,
  Marker,
  Popup,
  CircleMarker,
  useMap,
} from 'react-leaflet';
import {
  Upload,
  MapPin,
  Clock,
  Check,
  X,
  FileUp,
  Loader2,
  AlertCircle,
  BookOpen,
  Plus,
  Camera,
  Trash2,
} from 'lucide-react';
import api, { API_URL } from '../api';
import '../leafletIconFix';
import { formatTime } from '../utils/format';

function ChangeMapView({ bounds }) {
  const map = useMap();

  useEffect(() => {
    const refresh = () => map.invalidateSize();
    const timer = setTimeout(refresh, 200);
    window.addEventListener('resize', refresh);

    if (bounds && bounds.length > 0) {
      map.fitBounds(bounds, { padding: [50, 50] });
    }

    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', refresh);
    };
  }, [bounds, map]);

  return null;
}

export default function RoutesTab({ onLogout }) {
  const [trips, setTrips] = useState([]);
  const [selectedTripId, setSelectedTripId] = useState('');
  const [trip, setTrip] = useState(null);
  const [simplifiedPoints, setSimplifiedPoints] = useState([]);
  const [detectedStays, setDetectedStays] = useState([]);
  const [summary, setSummary] = useState(null);

  const [listLoading, setListLoading] = useState(true);
  const [tripLoading, setTripLoading] = useState(false);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [error, setError] = useState(null);

  const [showUpload, setShowUpload] = useState(false);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadDestination, setUploadDestination] = useState('');
  const [uploadFile, setUploadFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [photoUploadingId, setPhotoUploadingId] = useState(null);
  const [photoVersion, setPhotoVersion] = useState(Date.now());
  const [deleting, setDeleting] = useState(false);
  const [useLlm, setUseLlm] = useState(false); // czy nazwy postojów podpowiada też LLM
  const latestRequest = useRef(0); // numer ostatniego żądania, żeby ignorować spóźnione odpowiedzi

  const handleAuthError = useCallback(
    (err) => {
      if (err.response?.status === 401 || err.response?.status === 403) {
        onLogout();
        return true;
      }
      return false;
    },
    [onLogout]
  );

  const fetchTripsList = useCallback(
    async (preferTripId = null) => {
      setListLoading(true);
      setError(null);
      try {
        const res = await api.get('/trips');
        const list = Array.isArray(res.data) ? res.data : res.data.trips || [];
        setTrips(list);

        if (preferTripId) {
          setSelectedTripId(preferTripId);
        } else if (list.length > 0) {
          setSelectedTripId((prev) => prev || list[0].id);
        }
      } catch (err) {
        if (!handleAuthError(err)) {
          setError('Nie udało się pobrać listy tras.');
        }
      } finally {
        setListLoading(false);
      }
    },
    [handleAuthError]
  );

  useEffect(() => {
    fetchTripsList();
  }, [fetchTripsList]);

  const fetchTripDetails = useCallback(
    async (id) => {
      if (!id) return;
      const requestId = ++latestRequest.current;
      setTripLoading(true);
      setError(null);
      setSummary(null);

      try {
        const [tripRes, simplifiedRes, staysRes] = await Promise.all([
          api.get(`/trips/${id}`),
          api.get(`/trips/${id}/simplified?epsilon=10`),
          api.get(`/trips/${id}/stay-points?minDuration=15${useLlm ? '&llm=true' : ''}`),
        ]);

        // użytkownik zdążył wybrać inną trasę - wynik tej jest już nieaktualny
        if (requestId !== latestRequest.current) return;

        setTrip(tripRes.data);
        setSimplifiedPoints(simplifiedRes.data.points || []);

        const staysWithInputs = (staysRes.data.stayPoints || []).map((sp, idx) => ({
          ...sp,
          tempId: `stay_${idx}`,
          customName: sp.suggestedName || sp.street || 'Nowe miejsce',
        }));
        setDetectedStays(staysWithInputs);
      } catch (err) {
        if (!handleAuthError(err)) {
          setError(err.response?.data?.error || 'Błąd podczas ładowania trasy.');
        }
      } finally {
        if (requestId === latestRequest.current) setTripLoading(false);
      }
    },
    [handleAuthError, useLlm]
  );

  useEffect(() => {
    if (selectedTripId) {
      fetchTripDetails(selectedTripId);
    }
  }, [selectedTripId, fetchTripDetails]);

  const handleUploadGpx = async (e) => {
    e.preventDefault();
    if (!uploadFile || !uploadTitle.trim() || !uploadDestination.trim()) {
      setError('Wypełnij tytuł, miasto oraz wybierz plik .gpx.');
      return;
    }

    setUploading(true);
    setError(null);

    const formData = new FormData();
    formData.append('file', uploadFile);
    formData.append('title', uploadTitle.trim());
    formData.append('destination', uploadDestination.trim());

    try {
      const res = await api.post('/trips/import-gpx', formData);
      const newId = res.data.tripId || res.data.trip?.id || res.data.id;

      setUploadTitle('');
      setUploadDestination('');
      setUploadFile(null);
      setShowUpload(false);

      // zmiana selectedTripId uruchamia pobranie szczegółów w useEffect powyżej
      await fetchTripsList(newId);
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err.response?.data?.error || 'Nie udało się zaimportować pliku GPX.');
      }
    } finally {
      setUploading(false);
    }
  };

  const handleConfirmStayPoint = async (stay) => {
    setActionLoadingId(stay.tempId);
    setError(null);

    try {
      const payload = {
        name: stay.customName,
        latitude: stay.latitude,
        longitude: stay.longitude,
        visited_at: stay.arrivedAt,
        description: `Postój: ${stay.durationMinutes} min (${formatTime(stay.arrivedAt)} - ${formatTime(stay.departedAt)})`,
      };

      const res = await api.post(`/trips/${selectedTripId}/confirm-stay-point`, payload);

      setTrip((prev) => ({
        ...prev,
        trip_points: [...(prev?.trip_points || []), res.data.point],
      }));
      setDetectedStays((prev) => prev.filter((s) => s.tempId !== stay.tempId));
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err.response?.data?.error || 'Nie udało się zatwierdzić punktu.');
      }
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleGenerateSummary = async () => {
    if (!selectedTripId) return;
    setSummaryLoading(true);
    setError(null);

    try {
      const res = await api.post(`/trips/${selectedTripId}/generate-summary`);
      setSummary(res.data.summary);
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err.response?.data?.error || 'Nie udało się wygenerować podsumowania.');
      }
    } finally {
      setSummaryLoading(false);
    }
  };

  const handleUploadPointPhoto = async (pointId, file) => {
    if (!file) return;
    setPhotoUploadingId(pointId);
    setError(null);

    const formData = new FormData();
    formData.append('photo', file);

    try {
      const res = await api.post(`/trips/points/${pointId}/photo`, formData);
      const updated = res.data.point;

      setTrip((prev) => ({
        ...prev,
        trip_points: (prev?.trip_points || []).map((p) =>
          p.id === pointId ? { ...p, photo_s3_key: updated.photo_s3_key } : p
        ),
      }));
      setPhotoVersion(Date.now());
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err.response?.data?.error || 'Nie udało się wgrać zdjęcia.');
      }
    } finally {
      setPhotoUploadingId(null);
    }
  };

  const handleDeletePointPhoto = async (pointId) => {
    setPhotoUploadingId(pointId);
    setError(null);

    try {
      await api.delete(`/trips/points/${pointId}/photo`);
      setTrip((prev) => ({
        ...prev,
        trip_points: (prev?.trip_points || []).map((p) =>
          p.id === pointId ? { ...p, photo_s3_key: null } : p
        ),
      }));
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err.response?.data?.error || 'Nie udało się usunąć zdjęcia.');
      }
    } finally {
      setPhotoUploadingId(null);
    }
  };

  const handleDeleteTrip = async () => {
    if (!selectedTripId) return;
    const current = trips.find((t) => t.id === selectedTripId);
    if (!window.confirm(`Usunąć trasę "${current?.title || ''}" razem ze wszystkimi punktami i zdjęciami?`)) return;

    setDeleting(true);
    setError(null);
    try {
      await api.delete(`/trips/${selectedTripId}`);
      latestRequest.current++; // ignorujemy ewentualne spóźnione odpowiedzi dla usuniętej trasy
      const remaining = trips.filter((t) => t.id !== selectedTripId);
      setTrips(remaining);
      setSelectedTripId(remaining[0]?.id || '');
      setTrip(null);
      setSimplifiedPoints([]);
      setDetectedStays([]);
      setSummary(null);
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err.response?.data?.error || 'Nie udało się usunąć trasy.');
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleNameChange = (tempId, newName) => {
    setDetectedStays((prev) =>
      prev.map((s) => (s.tempId === tempId ? { ...s, customName: newName } : s))
    );
  };

  const handleDismissStay = (tempId) => {
    setDetectedStays((prev) => prev.filter((s) => s.tempId !== tempId));
  };

  const polylinePositions = simplifiedPoints.map((p) => [p.latitude, p.longitude]);
  // Na liście i mapie pokazujemy tylko punkty zatwierdzone przez użytkownika
  const confirmedPois = trip?.trip_points?.filter((p) => p.is_confirmed) || [];

  return (
    <div className="grid grid-cols-1 md:grid-cols-[360px_1fr] lg:grid-cols-[430px_1fr] md:h-[calc(100vh-64px)] bg-slate-50">
      {/* Lewy panel */}
      <aside className="bg-white border-r border-slate-200 flex flex-col min-h-0 md:h-full overflow-hidden z-10">
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">Moje trasy</h2>
            <button
              type="button"
              onClick={() => setShowUpload((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                showUpload
                  ? 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                  : 'bg-[#006ce4] hover:bg-[#0057b8] text-white'
              }`}
            >
              {showUpload ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{showUpload ? 'Anuluj' : 'Dodaj GPX'}</span>
            </button>
          </div>

          {showUpload && (
            <form
              onSubmit={handleUploadGpx}
              className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="Nazwa trasy"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#006ce4]"
                />
                <input
                  type="text"
                  required
                  value={uploadDestination}
                  onChange={(e) => setUploadDestination(e.target.value)}
                  placeholder="Miasto / Region"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#006ce4]"
                />
              </div>

              <label className="flex items-center justify-center gap-2 px-3 py-2.5 border border-dashed border-slate-300 hover:border-[#006ce4] rounded-lg cursor-pointer bg-white transition text-xs text-slate-600">
                <FileUp className="w-4 h-4 text-[#006ce4]" />
                <span className="truncate">
                  {uploadFile ? uploadFile.name : 'Wybierz plik .gpx'}
                </span>
                <input
                  type="file"
                  accept=".gpx"
                  className="hidden"
                  onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                />
              </label>

              <button
                type="submit"
                disabled={uploading}
                className="w-full py-2 bg-[#003580] hover:bg-[#00265c] disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition flex items-center justify-center gap-2"
              >
                {uploading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Przesyłanie...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" />
                    <span>Zapisz trasę</span>
                  </>
                )}
              </button>
            </form>
          )}

          {listLoading ? (
            <div className="flex items-center gap-2 text-xs text-slate-500 py-1">
              <Loader2 className="w-4 h-4 animate-spin text-[#006ce4]" />
              <span>Ładowanie tras...</span>
            </div>
          ) : trips.length === 0 ? (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
              Brak zapisanych tras. Kliknij <strong>Dodaj GPX</strong>, aby wgrać pierwszą.
            </div>
          ) : (
            <div className="space-y-2.5">
              <select
                value={selectedTripId}
                onChange={(e) => setSelectedTripId(e.target.value)}
                className="w-full px-3 py-2 text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-[#003580]"
              >
                {trips.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} — {t.destination}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleDeleteTrip}
                disabled={deleting || tripLoading}
                className="w-full py-2 px-4 bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 disabled:opacity-60 text-xs font-semibold rounded-lg transition flex items-center justify-center gap-2"
              >
                {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                <span>{deleting ? 'Usuwanie...' : 'Usuń tę trasę'}</span>
              </button>

              {trip && (
                <button
                  type="button"
                  onClick={handleGenerateSummary}
                  disabled={summaryLoading || tripLoading}
                  className="w-full py-2 px-4 bg-[#003580] hover:bg-[#00265c] disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition flex items-center justify-center gap-2"
                >
                  {summaryLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <BookOpen className="w-3.5 h-3.5" />
                  )}
                  <span>{summaryLoading ? 'Tworzenie dziennika...' : 'Utwórz dziennik podróży'}</span>
                </button>
              )}

              <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useLlm}
                  onChange={(e) => setUseLlm(e.target.checked)}
                />
                Podpowiadaj nazwy miejsc modelem AI (wolniejsze)
              </label>
            </div>
          )}
        </div>

        {error && (
          <div className="mx-4 mt-3 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {tripLoading && (
            <div className="py-10 text-center text-slate-500 text-xs flex flex-col items-center gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-[#006ce4]" />
              <span>Ładowanie trasy...</span>
            </div>
          )}

          {/* Dziennik podróży */}
          {!tripLoading && summary && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div className="flex items-center justify-between mb-2 pb-2 border-b border-slate-200">
                <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-[#003580]" />
                  Dziennik podróży
                </span>
                <button
                  type="button"
                  onClick={() => setSummary(null)}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                {summary}
              </div>
            </div>
          )}

          {/* Wykryte postoje */}
          {!tripLoading && detectedStays.length > 0 && (
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                Propozycje miejsc ({detectedStays.length})
              </h3>
              <div className="space-y-2.5">
                {detectedStays.map((stay) => (
                  <div
                    key={stay.tempId}
                    className="p-3 bg-amber-50/50 border border-amber-200 rounded-xl space-y-2"
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-600">
                      <span className="font-semibold text-amber-800">
                        Postój: {stay.durationMinutes} min
                      </span>
                      <span>
                        {formatTime(stay.arrivedAt)} – {formatTime(stay.departedAt)}
                      </span>
                    </div>

                    <input
                      type="text"
                      value={stay.customName}
                      onChange={(e) => handleNameChange(stay.tempId, e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-[#003580]"
                    />

                    {stay.street && (
                      <p className="text-[11px] text-slate-500 flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{stay.street}</span>
                      </p>
                    )}

                    <div className="flex gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => handleConfirmStayPoint(stay)}
                        disabled={actionLoadingId === stay.tempId}
                        className="flex-1 py-1.5 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition flex items-center justify-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{actionLoadingId === stay.tempId ? 'Zapisywanie...' : 'Zapisz'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDismissStay(stay.tempId)}
                        className="py-1.5 px-3 bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-xs font-medium rounded-lg"
                      >
                        Pomiń
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Zapisane punkty na trasie */}
          {!tripLoading && trip && (
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                Odwiedzone miejsca ({confirmedPois.length})
              </h3>

              {confirmedPois.length === 0 ? (
                <p className="text-xs text-slate-400 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
                  Brak zapisanych miejsc dla tej trasy.
                </p>
              ) : (
                <div className="space-y-3">
                  {confirmedPois.map((poi) => (
                    <div
                      key={poi.id}
                      className="p-3.5 bg-white border border-slate-200 rounded-xl space-y-2.5"
                    >
                      <p className="text-sm font-bold text-slate-900">{poi.name}</p>

                      {poi.photo_s3_key && (
                        <div className="rounded-lg overflow-hidden border border-slate-200 h-36 bg-slate-100">
                          <img
                            src={`${API_URL}/trips/points/${poi.id}/photo?v=${photoVersion}`}
                            alt={poi.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}

                      {poi.description && (
                        <p className="text-xs text-slate-600">{poi.description}</p>
                      )}

                      <div className="flex items-center justify-between pt-1 gap-2">
                        {poi.visited_at ? (
                          <p className="text-[11px] text-slate-400 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>{new Date(poi.visited_at).toLocaleString('pl-PL')}</span>
                          </p>
                        ) : (
                          <span />
                        )}

                        <div className="flex items-center gap-1.5">
                          <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer transition">
                            {photoUploadingId === poi.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Camera className="w-3.5 h-3.5" />
                            )}
                            <span>{poi.photo_s3_key ? 'Zmień' : 'Dodaj zdjęcie'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              disabled={photoUploadingId === poi.id}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleUploadPointPhoto(poi.id, file);
                                e.target.value = '';
                              }}
                            />
                          </label>

                          {poi.photo_s3_key && (
                            <button
                              type="button"
                              title="Usuń zdjęcie"
                              disabled={photoUploadingId === poi.id}
                              onClick={() => handleDeletePointPhoto(poi.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Mapa */}
      <div className="relative z-0 h-[450px] md:h-[calc(100vh-64px)] w-full">
        <MapContainer
          center={[51.11, 17.03]}
          zoom={13}
          className="h-full w-full"
          style={{ height: '100%', width: '100%', minHeight: '450px' }}
        >
          <TileLayer
            attribution='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <ChangeMapView bounds={polylinePositions} />

          {polylinePositions.length > 0 && (
            <Polyline
              positions={polylinePositions}
              color="#006ce4"
              weight={4.5}
              opacity={0.9}
            />
          )}

          {detectedStays.map((stay) => (
            <CircleMarker
              key={stay.tempId}
              center={[stay.latitude, stay.longitude]}
              radius={9}
              pathOptions={{
                color: '#d97706',
                fillColor: '#fbbf24',
                fillOpacity: 0.75,
                weight: 2,
              }}
            >
              <Popup>
                <div className="text-slate-900 text-xs">
                  <strong className="block text-amber-700 font-bold">
                    Postój ({stay.durationMinutes} min)
                  </strong>
                  <p className="mt-1 font-semibold">{stay.customName}</p>
                </div>
              </Popup>
            </CircleMarker>
          ))}

          {confirmedPois.map((poi) => (
            <Marker key={poi.id} position={[poi.latitude, poi.longitude]}>
              <Popup>
                <div className="text-slate-900 text-xs w-48">
                  {poi.photo_s3_key && (
                    <img
                      src={`${API_URL}/trips/points/${poi.id}/photo?v=${photoVersion}`}
                      alt={poi.name}
                      className="w-full h-28 object-cover rounded-lg mb-2"
                    />
                  )}
                  <strong className="block text-sm font-bold text-[#003580]">{poi.name}</strong>
                  {poi.description && <p className="mt-1 text-slate-600">{poi.description}</p>}
                  {poi.visited_at && (
                    <p className="mt-1 text-slate-400 text-[10px]">
                      {new Date(poi.visited_at).toLocaleString('pl-PL')}
                    </p>
                  )}
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>
    </div>
  );
}