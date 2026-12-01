import { useState, useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
import { Loader2, AlertCircle, Globe2 } from 'lucide-react';
import api from '../api';
import '../leafletIconFix';

// Dopasowuje widok mapy do wszystkich odwiedzonych miejsc
function FitToPlaces({ positions }) {
  const map = useMap();
  useEffect(() => {
    const timer = setTimeout(() => map.invalidateSize(), 150);
    if (positions.length > 0) {
      map.fitBounds(positions, { padding: [40, 40], maxZoom: 12 });
    }
    return () => clearTimeout(timer);
  }, [positions, map]);
  return null;
}

// Mapa świata: wszystkie zatwierdzone miejsca użytkownika ze wszystkich wycieczek
export default function WorldMapTab({ onLogout }) {
  const [places, setPlaces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    api
      .get('/trips/visited')
      .then((res) => {
        if (!cancelled) setPlaces(res.data.places || []);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 401 || err.response?.status === 403) {
          onLogout();
          return;
        }
        setError('Nie udało się pobrać odwiedzonych miejsc.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [onLogout]);

  const positions = useMemo(() => places.map((p) => [p.latitude, p.longitude]), [places]);
  const tripCount = useMemo(() => new Set(places.map((p) => p.trips?.id)).size, [places]);

  return (
    <div className="flex-1 flex flex-col">
      <div className="px-4 sm:px-6 py-3 bg-white border-b border-slate-200 flex items-center gap-3 text-sm">
        <Globe2 className="w-5 h-5 text-[#003580]" />
        <h2 className="font-bold text-slate-900">Mapa odwiedzonych miejsc</h2>
        {!loading && (
          <span className="text-xs text-slate-500">
            {places.length} miejsc w {tripCount} trasach
          </span>
        )}
        {loading && <Loader2 className="w-4 h-4 animate-spin text-[#006ce4]" />}
        {error && (
          <span className="text-xs text-rose-700 flex items-center gap-1">
            <AlertCircle className="w-4 h-4" /> {error}
          </span>
        )}
      </div>

      <div className="relative z-0 h-[calc(100vh-64px-49px)] w-full">
        <MapContainer center={[30, 10]} zoom={2} minZoom={2} style={{ height: '100%', width: '100%' }}>
          <TileLayer
            attribution='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitToPlaces positions={positions} />

          {places.map((p) => (
            <CircleMarker
              key={p.id}
              center={[p.latitude, p.longitude]}
              radius={7}
              pathOptions={{ color: '#003580', fillColor: '#006ce4', fillOpacity: 0.8, weight: 2 }}
            >
              <Popup>
                <div className="text-xs text-slate-900">
                  <strong className="block text-sm text-[#003580]">{p.name}</strong>
                  <span className="text-slate-600">{p.trips?.title} ({p.trips?.destination})</span>
                  {p.visited_at && (
                    <p className="mt-1 text-slate-400 text-[10px]">
                      {new Date(p.visited_at).toLocaleDateString('pl-PL')}
                    </p>
                  )}
                </div>
              </Popup>
            </CircleMarker>
          ))}
        </MapContainer>
      </div>
    </div>
  );
}
