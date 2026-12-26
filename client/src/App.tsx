import React, { useState } from 'react';
import { LandingAuth } from './pages/LandingAuth';
import { Dashboard } from './pages/Dashboard';
import { AdminPanel } from './pages/AdminPanel';

export function App() {
  const [userToken, setUserToken] = useState<string | null>(() =>
    localStorage.getItem('mlm_user_token')
  );
  const [view, setView] = useState<'main' | 'admin'>(() =>
    window.location.pathname.startsWith('/admin') ? 'admin' : 'main'
  );

  const goAdmin = () => {
    window.history.pushState({}, '', '/admin');
    setView('admin');
  };

  const goMain = () => {
    window.history.pushState({}, '', '/');
    setView('main');
  };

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
      onGoAdmin={goAdmin}
    />
  );
}

export default App;
