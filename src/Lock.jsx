import { useState } from 'react';
import { api } from './api.js';
import { Burst, TAPE, TiedCircles } from './bits.jsx';

export default function Lock({ onUnlock }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [shakes, setShakes] = useState(0);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/api/login', { method: 'POST', body: { passcode: code } });
      setOpening(true);
      // let the hearts fly before the page swaps in
      setTimeout(onUnlock, 750);
    } catch (err) {
      setError(err.message);
      setShakes((n) => n + 1);
      setBusy(false);
    }
  }

  return (
    <main className="lock dots">
      <form className={`lock-card torn ${shakes ? (shakes % 2 ? 'shake1' : 'shake2') : ''}`} onSubmit={submit}>
        <span className="tape" aria-hidden="true" style={{ backgroundColor: TAPE[1] }} />
        <div className="lock-art-wrap">
          <TiedCircles className="lock-art" />
          {opening && <div className="burst-anchor"><Burst /></div>}
        </div>
        <h1 className="display lock-title">Hey, you.</h1>
        <p className="lock-text">This page is just for us. What’s the passcode?</p>
        <label className="sr-only" htmlFor="code">Passcode</label>
        <input id="code" className="input" type="password" autoComplete="off" autoFocus value={code} onChange={(e) => setCode(e.target.value)} />
        <p className="err" role="alert">{error}</p>
        <button className="btn squeeze" disabled={busy || !code}>{opening ? 'Opening…' : 'Let me in'}</button>
      </form>
    </main>
  );
}
