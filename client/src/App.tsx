import React, { useEffect, useState } from 'react';
import { LandingAuth } from './pages/LandingAuth';
import { Dashboard } from './pages/Dashboard';
import { AdminPanel } from './pages/AdminPanel';
import { apiRequest } from './lib/api';

export function App() {
  const [userToken, setUserToken] = useState<string | null>(() =>
    localStorage.getItem('mlm_user_token')
  );
  const [view, setView] = useState<'checking' | 'main' | 'admin'>('checking');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const magicAuth = params.get('auth');
    if (magicAuth) {
      apiRequest<{ jwtToken: string }>(
        `/api/auth/telegram/magic/${encodeURIComponent(magicAuth)}`
      )
        .then((res) => {
          localStorage.setItem('mlm_user_token', res.jwtToken);
          setUserToken(res.jwtToken);
          window.history.replaceState({}, '', '/');
          setView('main');
        })
        .catch(() => {
          window.history.replaceState({}, '', '/');
          setView('main');
        });
      return;
    }

    const pathname = window.location.pathname.replace(/^\/+|\/+$/g, '');
    if (!pathname) {
      setView('main');
      return;
    }

    apiRequest<{ isAdminPath: boolean }>(
      `/api/auth/check-admin-path?path=${encodeURIComponent(pathname)}`
    )
      .then((res) => {
        setView(res.isAdminPath ? 'admin' : 'main');
      })
      .catch(() => {
        setView('main');
      });
  }, []);

  const goMain = () => {
    window.history.pushState({}, '', '/');
    setView('main');
  };

  if (view === 'checking') {
    return (
      <div className="min-h-screen bg-[#090d16] flex items-center justify-center text-xs text-slate-500">
        Yuklanmoqda...
      </div>
    );
  }

  if (view === 'admin') {
    return <AdminPanel onBack={goMain} />;
  }

  if (userToken) {
    return (
      <Dashboard
        onLogout={() => {
          localStorage.removeItem('mlm_user_token');
          setUserToken(null);
        }}
      />
    );
  }

  return (
    <LandingAuth
      onAuthenticated={(token) => setUserToken(token)}
    />
  );
}

export default App;
