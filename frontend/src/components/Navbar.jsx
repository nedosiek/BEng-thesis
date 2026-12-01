import { useState } from 'react';
import { Compass, CalendarRange, Map, LogOut, Settings, X, Lock, Check } from 'lucide-react';
import api from '../api';

export default function Navbar({ activeTab, setActiveTab, userEmail, onLogout }) {
  const [showSettings, setShowSettings] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await api.post('/auth/change-password', {
        currentPassword,
        newPassword,
      });
      setMsg({ type: 'success', text: res.data.message || 'Hasło zostało zmienione.' });
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setMsg({
        type: 'error',
        text: err.response?.data?.error || 'Nie udało się zmienić hasła.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-30 bg-[#003580] text-white border-b border-blue-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Logo */}
          <button
            type="button"
            onClick={() => setActiveTab('planner')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="w-8 h-8 bg-emerald-400 text-[#003580] rounded-lg flex items-center justify-center">
              <Compass className="w-5 h-5" />
            </div>
            <span className="text-xl font-extrabold tracking-tight">
              Way<span className="text-emerald-400">ToTravel</span>
            </span>
          </button>

          {/* Nawigacja */}
          <nav className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('planner')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-semibold transition ${
                activeTab === 'planner'
                  ? 'bg-white/15 text-white'
                  : 'text-blue-100 hover:bg-white/10'
              }`}
            >
              <CalendarRange className="w-4 h-4" />
              <span>Planer</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('routes')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-semibold transition ${
                activeTab === 'routes'
                  ? 'bg-white/15 text-white'
                  : 'text-blue-100 hover:bg-white/10'
              }`}
            >
              <span>Moje Trasy</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('world')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-semibold transition ${
                activeTab === 'world'
                  ? 'bg-white/15 text-white'
                  : 'text-blue-100 hover:bg-white/10'
              }`}
            >
              <span>Mapa świata</span>
            </button>
          </nav>

          {/* Konto i ustawienia */}
          <div className="flex items-center gap-2">
            <span className="hidden md:inline text-xs text-blue-200 max-w-[170px] truncate mr-1">
              {userEmail}
            </span>
            <button
              type="button"
              onClick={() => {
                setShowSettings(true);
                setMsg(null);
              }}
              title="Ustawienia konta"
              className="p-2 rounded-lg text-blue-100 hover:bg-white/10 hover:text-white transition"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onLogout}
              title="Wyloguj się"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/20 text-white transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Wyloguj</span>
            </button>
          </div>
        </div>
      </header>

      {/* Modal ustawień (zmiana hasła) */}
      {showSettings && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#003580]" />
                Ustawienia konta
              </h3>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 text-xs text-slate-500">
              Zalogowano jako: <strong className="text-slate-800">{userEmail}</strong>
            </div>

            {msg && (
              <div
                className={`mt-4 p-3 rounded-lg text-xs font-medium flex items-center gap-2 ${
                  msg.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                {msg.type === 'success' && <Check className="w-4 h-4 shrink-0" />}
                <span>{msg.text}</span>
              </div>
            )}

            <form onSubmit={handleChangePassword} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Obecne hasło
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#003580]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nowe hasło (min. 6 znaków)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#003580]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSettings(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Zamknij
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold bg-[#003580] hover:bg-[#00265c] disabled:opacity-60 text-white rounded-lg"
                >
                  {saving ? 'Zapisywanie...' : 'Zmień hasło'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}