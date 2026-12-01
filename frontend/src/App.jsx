import { useState } from 'react';
import AuthScreen from './components/AuthScreen';
import Navbar from './components/Navbar';
import PlannerTab from './components/PlannerTab';
import RoutesTab from './components/RoutesTab';
import WorldMapTab from './components/WorldMapTab';

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('jwt_token') || '');
  const [userEmail, setUserEmail] = useState(localStorage.getItem('user_email') || '');
  const [activeTab, setActiveTab] = useState('planner'); // 'planner' | 'routes' | 'world'

  const handleAuthSuccess = (newToken, email) => {
    setToken(newToken);
    setUserEmail(email);
  };

  const handleLogout = () => {
    localStorage.removeItem('jwt_token');
    localStorage.removeItem('user_email');
    setToken('');
    setUserEmail('');
  };

  if (!token) {
    return <AuthScreen onAuthSuccess={handleAuthSuccess} />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 font-sans text-slate-900">
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        userEmail={userEmail}
        onLogout={handleLogout}
      />

      <main className="flex-1 flex flex-col">
        {activeTab === 'planner' && <PlannerTab onLogout={handleLogout} />}
        {activeTab === 'routes' && <RoutesTab onLogout={handleLogout} />}
        {activeTab === 'world' && <WorldMapTab onLogout={handleLogout} />}
      </main>
    </div>
  );
}