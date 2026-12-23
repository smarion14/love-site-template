import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import Lock from './Lock.jsx';
import LovePage from './LovePage.jsx';
import Admin from './Admin.jsx';
import { Heart } from './bits.jsx';

export default function App() {
  const [state, setState] = useState({ status: 'loading' });
  const load = useCallback(
    () =>
      api('/api/content')
        .then((content) => setState({ status: 'ready', content }))
        .catch((e) => setState({ status: e.status === 401 ? 'locked' : 'error', error: e.message })),
    []
  );
  useEffect(() => { load(); }, [load]);

  if (state.status === 'loading') return <div className="center"><Heart className="beat" size={40} /></div>;
  if (state.status === 'error') return <div className="center"><p>{state.error}. Refresh to try again.</p></div>;

  if (window.location.pathname.startsWith('/admin')) {
    const isAdmin = state.status === 'ready' && state.content.role === 'admin';
    return <Admin content={isAdmin ? state.content : null} reload={load} />;
  }
  if (state.status === 'locked') return <Lock onUnlock={load} />;
  return <LovePage content={state.content} />;
}
