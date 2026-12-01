import { useState } from 'react';
import { Compass, Mail, Lock, User, ArrowRight, MapPin, Sparkles, ShieldCheck } from 'lucide-react';
import api from '../api';

export default function AuthScreen({ onAuthSuccess }) {
  const [isLogin, setIsLogin] = useState(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      if (isLogin) {
        const res = await api.post('/auth/login', { email, password });
        const token = res.data.token;
        if (!token) throw new Error('Brak tokenu w odpowiedzi serwera.');
        localStorage.setItem('jwt_token', token);
        localStorage.setItem('user_email', email);
        onAuthSuccess(token, email);
      } else {
        await api.post('/auth/register', { name, email, password });
        // Po udanej rejestracji od razu logujemy użytkownika
        const loginRes = await api.post('/auth/login', { email, password });
        const token = loginRes.data.token;
        localStorage.setItem('jwt_token', token);
        localStorage.setItem('user_email', email);
        onAuthSuccess(token, email);
      }
    } catch (err) {
      setError(
        err.response?.data?.error ||
        err.response?.data?.message ||
        'Nie udało się uwierzytelnić. Sprawdź dane i spróbuj ponownie.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row font-sans text-slate-900">
      {/* Lewa strona - Hero (styl Booking/TripAdvisor) */}
      <div className="lg:w-1/2 bg-[#003580] text-white p-8 lg:p-16 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-emerald-500/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -left-20 w-96 h-96 bg-sky-400/20 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center gap-2.5">
          <div className="w-10 h-10 bg-emerald-400 text-[#003580] rounded-xl flex items-center justify-center shadow-lg">
            <Compass className="w-6 h-6" />
          </div>
          <span className="text-2xl font-extrabold tracking-tight">
            Way<span className="text-emerald-400">ToTravel</span>
          </span>
        </div>

        <div className="relative z-10 my-12 lg:my-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-emerald-300 text-xs font-semibold mb-6">
            <Sparkles className="w-3.5 h-3.5" /> Inteligentny Asystent Podróży
          </span>
          <h1 className="text-3xl lg:text-5xl font-extrabold leading-tight mb-5">
            Planuj mądrzej.<br />
            Odkrywaj i zapisuj<br />
            <span className="text-emerald-400">każdą trasę.</span>
          </h1>
          <p className="text-blue-100 text-sm lg:text-base max-w-md leading-relaxed">
            Dobieraj kierunki pod swój budżet z pomocą AI, generuj spersonalizowane plany dzień po dniu i zamieniaj ślady GPS w gotowe dzienniki wypraw.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-10 max-w-lg">
            <div className="bg-white/10 backdrop-blur-sm border border-white/15 rounded-xl p-4">
              <Sparkles className="w-5 h-5 text-emerald-400 mb-2" />
              <p className="font-semibold text-sm">Planer AI & Budżet</p>
              <p className="text-xs text-blue-200 mt-1">Rekomendacje miejsc i oś czasu dopasowane do Twoich preferencji.</p>
            </div>
            <div className="bg-white/10 backdrop-blur-sm border border-white/15 rounded-xl p-4">
              <MapPin className="w-5 h-5 text-emerald-400 mb-2" />
              <p className="font-semibold text-sm">Rekonstrukcja GPS</p>
              <p className="text-xs text-blue-200 mt-1">Automatyczne wykrywanie postojów z plików GPX i dziennik AI.</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center gap-2 text-xs text-blue-200">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Bezpieczne przechowywanie tras w chmurze S3 i PostgreSQL</span>
        </div>
      </div>

      {/* Prawa strona - Formularz */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200/80 p-8">
          <div className="mb-7">
            <h2 className="text-2xl font-bold text-slate-900">
              {isLogin ? 'Witaj ponownie' : 'Utwórz darmowe konto'}
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              {isLogin
                ? 'Zaloguj się, aby zarządzać swoimi podróżami i trasami.'
                : 'Zacznij planować i dokumentować swoje wyjazdy w jednym miejscu.'}
            </p>
          </div>

          {/* Przełącznik zakładek */}
          <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-xl mb-6">
            <button
              type="button"
              onClick={() => { setIsLogin(true); setError(null); }}
              className={`py-2 text-sm font-semibold rounded-lg transition ${
                isLogin ? 'bg-white text-[#003580] shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Logowanie
            </button>
            <button
              type="button"
              onClick={() => { setIsLogin(false); setError(null); }}
              className={`py-2 text-sm font-semibold rounded-lg transition ${
                !isLogin ? 'bg-white text-[#003580] shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Rejestracja
            </button>
          </div>

          {error && (
            <div className="mb-5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {!isLogin && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Imię / Nazwa użytkownika</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="np. Jan Kowalski"
                    className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#003580]/20 focus:border-[#003580] transition"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Adres e-mail</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="twoj@email.pl"
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#003580]/20 focus:border-[#003580] transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Hasło</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#003580]/20 focus:border-[#003580] transition"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 bg-[#003580] hover:bg-[#00265c] active:scale-[0.99] disabled:opacity-60 text-white font-semibold text-sm rounded-xl shadow-md transition flex items-center justify-center gap-2 mt-2"
            >
              <span>{loading ? 'Przetwarzanie...' : isLogin ? 'Zaloguj się' : 'Załóż konto'}</span>
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}