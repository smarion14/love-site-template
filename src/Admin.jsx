import { useRef, useState } from 'react';
import { api } from './api.js';

const COLORS = ['butter', 'pink', 'mint', 'sky'];

export default function Admin({ content, reload }) {
  return (
    <main className="admin">
      <div className="admin-head">
        <h1 className="display">Behind the scenes</h1>
        {content && (
          <div className="admin-links">
            <a href="/">View the site</a>
            <button type="button" className="link" onClick={() => api('/api/logout', { method: 'POST' }).then(reload)}>Log out</button>
          </div>
        )}
      </div>
      {content ? <Editor content={content} reload={reload} /> : <AdminLogin onDone={reload} />}
    </main>
  );
}

function AdminLogin({ onDone }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    try {
      await api('/api/admin/login', { method: 'POST', body: { password } });
      onDone();
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <form className="panel" onSubmit={submit}>
      <label className="field">Admin password
        <input className="input" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <p className="err" role="alert">{error}</p>
      <button className="btn">Log in</button>
    </form>
  );
}

function Editor({ content, reload }) {
  const [toast, setToast] = useState('');
  // run an API change, refresh content, report the outcome
  const run = async (fn, okMessage) => {
    try {
      await fn();
      await reload();
      setToast(okMessage);
    } catch (err) {
      setToast(err.message);
    }
    setTimeout(() => setToast(''), 2500);
  };
  const { settings, photos, notes } = content;
  return (
    <>
      <Settings settings={settings} run={run} />
      <Upload run={run} />
      <section className="panel">
        <h2>Photos ({photos.length})</h2>
        {photos.length === 0 && <p className="small">No photos yet. Upload one above.</p>}
        <div className="rows">{photos.map((p) => <PhotoRow key={p.id} photo={p} run={run} />)}</div>
      </section>
      <section className="panel">
        <h2>Notes</h2>
        <div className="rows">{notes.map((n) => <NoteRow key={n.id} note={n} run={run} />)}</div>
        <NewNote run={run} />
      </section>
      <p className={`toast ${toast ? 'show' : ''}`} role="status">{toast}</p>
    </>
  );
}

function Settings({ settings, run }) {
  const [s, setS] = useState(settings);
  const set = (k) => (e) => setS({ ...s, [k]: e.target.value });
  const save = (e) => {
    e.preventDefault();
    run(() => api('/api/settings', { method: 'PUT', body: s }), 'Saved');
  };
  return (
    <form className="panel" onSubmit={save}>
      <h2>The basics</h2>
      <div className="grid2">
        <label className="field">Their name<input className="input" value={s.partnerName} onChange={set('partnerName')} maxLength={60} /></label>
        <label className="field">Your name<input className="input" value={s.yourName} onChange={set('yourName')} maxLength={60} /></label>
        <label className="field">Together since<input className="input" type="date" value={s.since} onChange={set('since')} /></label>
        <label className="field">Accent colour<input className="input color" type="color" value={s.accent} onChange={set('accent')} /></label>
      </div>
      <button className="btn">Save</button>
    </form>
  );
}

function Upload({ run }) {
  const file = useRef(null);
  const [f, setF] = useState({ slot: 'wall', caption: '', date: '', back: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (!file.current.files[0]) return;
    const form = new FormData();
    form.append('photo', file.current.files[0]);
    Object.entries(f).forEach(([k, v]) => form.append(k, v));
    setBusy(true);
    await run(() => api('/api/photos', { method: 'POST', form }), 'Photo added');
    setBusy(false);
    file.current.value = '';
    setF({ ...f, caption: '', date: '', back: '' });
  };
  return (
    <form className="panel" onSubmit={submit}>
      <h2>Add a photo</h2>
      <div className="grid2">
        <label className="field">Photo (JPEG, PNG, GIF or WebP, up to 15 MB)<input ref={file} className="input" type="file" accept="image/jpeg,image/png,image/gif,image/webp" required /></label>
        <label className="field">Where it goes
          <select className="input" value={f.slot} onChange={set('slot')}>
            <option value="wall">Photo wall</option>
            <option value="you">Tied together: you</option>
            <option value="me">Tied together: me</option>
            <option value="avatar-you">Circles at the top and in Hold my hand: you</option>
            <option value="avatar-me">Circles at the top and in Hold my hand: me</option>
          </select>
        </label>
        <label className="field">Caption<input className="input" value={f.caption} onChange={set('caption')} maxLength={80} placeholder="our first trip" /></label>
        <label className="field">Date label<input className="input" value={f.date} onChange={set('date')} maxLength={30} placeholder="Spring 2024" /></label>
      </div>
      {f.slot === 'wall' && (
        <label className="field">Little note under the photo (optional)<textarea className="input" rows={2} value={f.back} onChange={set('back')} maxLength={280} placeholder="Turn me over any time you miss me." /></label>
      )}
      <button className="btn" disabled={busy}>{busy ? 'Uploading…' : 'Upload'}</button>
    </form>
  );
}

function PhotoRow({ photo, run }) {
  const [p, setP] = useState(photo);
  const set = (k) => (e) => setP({ ...p, [k]: k === 'position' ? Number(e.target.value) : e.target.value });
  const where = { wall: 'Wall', you: 'Tied: you', me: 'Tied: me' }[photo.slot];
  return (
    <div className="row">
      <img className="thumb" src={photo.url} alt="" />
      <div className="row-fields">
        <p className="small">{where}</p>
        <label className="field">Caption<input className="input" value={p.caption} onChange={set('caption')} maxLength={80} /></label>
        {photo.slot === 'wall' && (
          <>
            <label className="field">Date label<input className="input" value={p.date} onChange={set('date')} maxLength={30} /></label>
            <label className="field">Little note under the photo (optional)<textarea className="input" rows={2} value={p.back} onChange={set('back')} maxLength={280} /></label>
            <label className="field narrow">Order<input className="input" type="number" value={p.position} onChange={set('position')} /></label>
          </>
        )}
        <div className="row-actions">
          <button type="button" className="btn small-btn" onClick={() => run(() => api(`/api/photos/${photo.id}`, { method: 'PATCH', body: p }), 'Saved')}>Save</button>
          <button type="button" className="btn ghost small-btn" onClick={() => confirm('Delete this photo for good?') && run(() => api(`/api/photos/${photo.id}`, { method: 'DELETE' }), 'Deleted')}>Delete</button>
        </div>
      </div>
    </div>
  );
}

function NoteRow({ note, run }) {
  const [n, setN] = useState(note);
  return (
    <div className={`row note-row ${n.color}`}>
      <div className="row-fields">
        <label className="field">Note<textarea className="input" rows={2} value={n.text} maxLength={200} onChange={(e) => setN({ ...n, text: e.target.value })} /></label>
        <div className="row-actions">
          <label className="field narrow">Colour
            <select className="input" value={n.color} onChange={(e) => setN({ ...n, color: e.target.value })}>
              {COLORS.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <button type="button" className="btn small-btn" onClick={() => run(() => api(`/api/notes/${note.id}`, { method: 'PATCH', body: { text: n.text, color: n.color } }), 'Saved')}>Save</button>
          <button type="button" className="btn ghost small-btn" onClick={() => confirm('Delete this note?') && run(() => api(`/api/notes/${note.id}`, { method: 'DELETE' }), 'Deleted')}>Delete</button>
        </div>
      </div>
    </div>
  );
}

function NewNote({ run }) {
  const [text, setText] = useState('');
  const [color, setColor] = useState('butter');
  const add = async (e) => {
    e.preventDefault();
    await run(() => api('/api/notes', { method: 'POST', body: { text, color } }), 'Note added');
    setText('');
  };
  return (
    <form className="new-note" onSubmit={add}>
      <label className="field">New note<textarea className="input" rows={2} value={text} maxLength={200} onChange={(e) => setText(e.target.value)} required /></label>
      <div className="row-actions">
        <label className="field narrow">Colour
          <select className="input" value={color} onChange={(e) => setColor(e.target.value)}>
            {COLORS.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <button className="btn small-btn">Add note</button>
      </div>
    </form>
  );
}
