import { useEffect, useRef, useState } from 'react';
import { TiedSim } from './rope.js';
import { Burst, Heart, TAPE, TiedCircles } from './bits.jsx';
import Scrapbook from './Scrapbook.jsx';

const NOTE_BG = { butter: 'var(--butter)', pink: 'var(--pink)', mint: 'var(--mint)', sky: 'var(--sky)' };
const NOTE_ROT = [-2, 2, -1, 3];

function daysSince(since) {
  const d = Math.floor((Date.now() - new Date(since).getTime()) / 86400000);
  return Number.isNaN(d) ? '?' : Math.max(0, d).toLocaleString('en-US');
}

// marks blocks .in once when they scroll into view (they arrive once), and sections .off while they are
// out of view (their looping motion pauses)
function useSightings(page) {
  useEffect(() => {
    const arrive = new IntersectionObserver(
      (entries) => entries.filter((e) => e.isIntersecting).forEach((e, i) => {
        // blocks that come into view together still arrive one after another
        if (i) e.target.style.setProperty('--wait', `${(0.5 + i / 3).toFixed(3)}s`);
        e.target.classList.add('in');
        arrive.unobserve(e.target);
      }),
      { threshold: 0.35 }
    );
    const pause = new IntersectionObserver((entries) => entries.forEach((e) => e.target.classList.toggle('off', !e.isIntersecting)));
    page.current.querySelectorAll('.arrives').forEach((el) => arrive.observe(el));
    page.current.querySelectorAll('.hero, .band, .sec, .hold, .foot').forEach((el) => pause.observe(el));
    return () => { arrive.disconnect(); pause.disconnect(); };
  }, [page]);
}

// stops everything that moves by itself; remembered on this device
function HoldStill() {
  const [still, setStill] = useState(() => localStorage.getItem('still') === '1');
  useEffect(() => {
    document.documentElement.classList.toggle('still', still);
    localStorage.setItem('still', still ? '1' : '0');
    return () => document.documentElement.classList.remove('still');
  }, [still]);
  return (
    <button type="button" className="still-tab hand" onClick={() => setStill(!still)}>
      <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14"><path d={still ? 'M4 2 L13 8 L4 14 Z' : 'M3 2h3.5v12H3zM9.5 2H13v12H9.5z'} fill="currentColor" /></svg>
      {still ? 'keep moving' : 'hold still'}
    </button>
  );
}

export default function LovePage({ content }) {
  const page = useRef(null);
  useSightings(page);
  const { settings, photos, notes } = content;
  const wall = photos.filter((p) => p.slot === 'wall');
  const avatar = (f) => (f ? `/uploads/${f}` : undefined);
  const you = avatar(settings.avatarYou), me = avatar(settings.avatarMe);
  return (
    <div ref={page} className="page dots" style={{ '--accent': settings.accent }}>
      <div className="wrap">
        <header className="hero">
          <div className="hero-text">
            <p className="hand kicker">A little website for {settings.partnerName}</p>
            <h1 className="display title">
              You&nbsp;&amp;&nbsp;me, stuck together like&nbsp;
              <span className="circled">
                glue
                <svg aria-hidden="true" viewBox="0 0 200 90" preserveAspectRatio="none">
                  <path className="draw late" d="M30 20 C 90 -6, 190 8, 192 44 S 110 92, 40 78 S -4 30, 50 12" fill="none" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                </svg>
              </span>
              .
            </h1>
            <p className="lede">A tiny corner of the internet for our photos, our silly little moments, and the things I don't say out loud enough.</p>
            <p className="tag">
              <svg className="tag-string" aria-hidden="true" viewBox="0 0 60 60"><path d="M4 4 C 10 30, 24 24, 30 38 S 44 50, 56 50" fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" /></svg>
              <span className="tag-card">
                <span className="display tag-days">{daysSince(settings.since)}</span>{' '}
                <span className="hand">days glued together</span>
              </span>
            </p>
          </div>
          <div className="scrap torn">
            <span className="tape one" aria-hidden="true" style={{ backgroundColor: TAPE[1] }} />
            <span className="tape two" aria-hidden="true" style={{ backgroundColor: TAPE[0] }} />
            <TiedCircles className="hero-art" you={you} me={me} />
          </div>
        </header>

        <FilmStrip photos={wall} />

        <section className="sec">
          <div className="sec-head">
            <h2 className="display">Proof we're always together</h2>
            <p className="hand aside arrives">
              (tap the book to open it)
              <svg className="aside-arrow" aria-hidden="true" viewBox="0 0 90 60">
                <path pathLength="1" d="M82 6 C 78 34, 48 48, 12 46" />
                <path pathLength="1" d="M24 35 L11 46 L25 55" />
              </svg>
            </p>
          </div>
          {wall.length ? (
            <Scrapbook photos={wall} partnerName={settings.partnerName} since={settings.since} />
          ) : (
            <p className="empty-wall hand">Photos coming soon.</p>
          )}
        </section>

        <section className="sec">
          <div className="strip arrives">
            <span className="tape small" aria-hidden="true" style={{ backgroundColor: TAPE[3] }} />
            <h2 className="display">Tied together</h2>
          </div>
          <TiedTogether you={photos.find((p) => p.slot === 'you')} me={photos.find((p) => p.slot === 'me')} />
        </section>

        {notes.length > 0 && (
          <section className="sec letter">
            <h2 className="display sec-title">A few things I want you to know.</h2>
            <NoteTrail notes={notes} />
          </section>
        )}

        <HoldHands you={you} me={me} />

        <footer className="foot">
          <p className="hand sign">Yours, always. {settings.yourName}</p>
        </footer>
      </div>
      <HoldStill />
    </div>
  );
}

// notes read in order: a zig-zag trail. As each one scrolls in, its arrow is drawn, the note lands, then its tape goes on
function NoteTrail({ notes }) {
  return (
    <ol className="trail">
      {notes.map((n, i) => (
        <li key={n.id} className={`trail-step arrives ${i % 2 ? 'right' : 'left'}`}>
          {i > 0 && (
            <svg className="trail-arrow" aria-hidden="true" viewBox="0 0 80 50">
              <path pathLength="1" d="M8 6 C 30 4, 58 14, 62 40" fill="none" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" />
              <path pathLength="1" d="M51 33 L62 42 L68 29" fill="none" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
          <p className={`note hand ${i % 2 ? 'ruled' : ''}`} style={{ '--r': `${NOTE_ROT[i % 4]}deg`, backgroundColor: NOTE_BG[n.color] }}>
            <span className="tape small" aria-hidden="true" style={{ backgroundColor: TAPE[(i + 2) % 4] }} />
            {n.text}
          </p>
        </li>
      ))}
    </ol>
  );
}

// a strip of 35mm film running the wall photos past, frame by frame
function FilmStrip({ photos }) {
  if (!photos.length) return null;
  // at least 8 frames so the strip always spans the screen
  const frames = Array.from({ length: Math.max(8, photos.length) }, (_, i) => photos[i % photos.length]);
  const row = (copy) =>
    frames.map((p, i) => (
      <figure key={`${copy}${i}`} className="frame" aria-hidden={copy ? true : undefined}>
        <img src={p.url} alt={copy ? '' : p.caption || `Photo ${i + 1}`} loading="lazy" draggable="false" />
        <span className="frame-no">{12 + i}{i % 2 ? 'A' : ''}</span>
      </figure>
    ));
  return (
    <div className="band">
      {/* second copy makes the loop seamless */}
      <div className="marquee film">{row(0)}{row(1)}</div>
    </div>
  );
}

function TiedPhoto({ photo, label, tape, refEl, handlers }) {
  return (
    <figure ref={refEl} className="tied-photo" {...handlers}>
      <span className="tape small" aria-hidden="true" style={{ backgroundColor: tape }} />
      {photo ? <img className="slot" src={photo.url} alt={photo.caption || label} draggable="false" /> : <div className="slot placeholder">Photo: {label}</div>}
      <figcaption className="hand tied-cap">{photo?.caption || label}</figcaption>
    </figure>
  );
}

function TiedTogether({ you, me }) {
  const stage = useRef(null), a = useRef(null), b = useRef(null), rope = useRef(null), sim = useRef(null);

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dims = () => [stage.current.clientWidth, stage.current.clientHeight, a.current.offsetWidth, a.current.offsetHeight];
    const [W, H, w, h] = dims();
    sim.current = new TiedSim({ W, H, w, h, reduce });
    // with reduced motion the string is already hanging when it first shows
    const hang = () => { if (reduce) for (let i = 0; i < 300; i++) sim.current.step(); };
    hang();
    const ro = new ResizeObserver(() => { sim.current.resize(...dims()); hang(); });
    ro.observe(stage.current);
    let raf;
    let last = 0, prev = 0, acc = 0, beat = 0;
    // frames since each photo was let go; it rocks to rest over the first eight
    const since = [99, 99], held = [false, false];
    const DROP = [4, 4, -2.5, -2.5, 1, 1, 0, 0];
    const section = stage.current.closest('.sec');
    const STEP = 1000 / 60, FRAME = 1000 / 12;
    // a held frame is never perfectly still: a fixed cycle of hand-placed nudges (deg, px)
    const NUDGE = [[0.6, 0.5], [-0.4, -0.5], [0.3, 0], [-0.7, 0.5]];
    const tick = (now) => {
      raf = requestAnimationFrame(tick);
      if (section.classList.contains('off')) { prev = 0; return; }
      const s = sim.current;
      const still = reduce || document.documentElement.classList.contains('still');
      // fixed 60Hz physics, so the string swings the same on 60Hz and 120Hz screens
      acc = Math.min(acc + (prev ? now - prev : STEP), 250);
      prev = now;
      while (acc >= STEP) { s.step(); acc -= STEP; }
      // the scene is shown at 12fps like stop motion; the photo under the finger
      // still updates every frame so dragging never lags
      const frame = reduce || now - last >= FRAME;
      if (frame) { last = now - last < 2 * FRAME ? last + FRAME : now; beat = (beat + 1) % (NUDGE.length * 2); }
      [a, b].forEach((el, i) => {
        const p = s.ph[i];
        if (held[i] && !p.drag) since[i] = 0;
        else if (frame) since[i] += 1;
        held[i] = p.drag;
        if (!frame && !p.drag) return;
        // each nudge is held for two frames ("on twos")
        const nudge = NUDGE[((beat >> 1) + i * 2) % NUDGE.length];
        const [rot, dy] = !p.drag && !reduce && since[i] < DROP.length ? [DROP[since[i]], 0] : p.drag || still ? [0, 0] : nudge;
        el.current.style.transform = `translate(${p.x}px,${(p.y + dy).toFixed(1)}px) rotate(${(p.r + rot).toFixed(2)}deg) scale(${p.s.toFixed(3)})`;
        el.current.style.zIndex = s.top === i ? 3 : 1; // the string runs between them
        el.current.classList.toggle('dragging', p.drag);
      });
      if (frame) rope.current.setAttribute('d', s.path());
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);

  const xy = (e) => {
    const r = stage.current.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const handlers = (i) => ({
    onPointerDown: (e) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      sim.current.down(i, ...xy(e));
    },
    onPointerMove: (e) => sim.current.move(i, ...xy(e)),
    onPointerUp: () => sim.current.up(i),
    onPointerCancel: () => sim.current.up(i)
  });

  return (
    <div ref={stage} className="stage">
      <TiedPhoto photo={you} label="you" tape={TAPE[0]} refEl={a} handlers={handlers(0)} />
      <TiedPhoto photo={me} label="me" tape={TAPE[1]} refEl={b} handlers={handlers(1)} />
      <p className="hand board-aside">(drag one, the other follows)</p>
      <svg className="rope" aria-hidden="true"><marker id="tie" viewBox="-6 -6 12 12" markerWidth="4" markerHeight="4"><circle r="4.5" fill="var(--accent)" /><path d="M-3 -1.5 Q0 1.5 3 -1" fill="none" stroke="rgba(60,10,5,.45)" strokeWidth="1.5" /></marker><path ref={rope} markerStart="url(#tie)" markerEnd="url(#tie)" fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" /></svg>
    </div>
  );
}

const LINES = ['Two people, a little too far apart.', 'Closer…', 'A bit closer…', 'Almost…', 'There you are. Stay.'];
// each blob's distance from centre; negative overlaps so the goo filter melts them
const PULLS = [90, 62, 38, 18, -8];

function HoldHands({ you, me }) {
  const [n, setN] = useState(0);
  const together = n === 4;
  const jelly = n === 0 ? '' : n % 2 ? 'j1' : 'j2';
  return (
    <section className="hold torn">
      <span className="tape one" aria-hidden="true" style={{ backgroundColor: TAPE[1] }} />
      <span className="tape two" aria-hidden="true" style={{ backgroundColor: TAPE[2] }} />
      <h2 className="display">We don't do distance.</h2>
      <div className="blobs" aria-hidden="true">
        <svg width="0" height="0" className="defs">
          <filter id="goo">
            <feGaussianBlur in="SourceGraphic" stdDeviation="10" result="blur" />
            <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 19 -9" result="goo" />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </svg>
        <div className="layer goo">
          <div className="mover" style={{ '--pull': `${-PULLS[n]}px` }}><div className={`blob a ${together ? 'melt' : ''}`} style={you && { backgroundImage: `url(${you})` }} /></div>
          <div className="mover" style={{ '--pull': `${PULLS[n]}px` }}><div className={`blob b ${together ? 'melt2' : ''}`} style={me && { backgroundImage: `url(${me})` }} /></div>
        </div>
        <div className="layer labels">
          <div className="mover label hand" style={{ '--pull': `${-PULLS[n]}px` }}>you</div>
          <div className="mover label hand" style={{ '--pull': `${PULLS[n]}px` }}>me</div>
        </div>
        {together && (
          <>
            <Heart size={44} className="pop top-heart" />
            <Burst />
          </>
        )}
      </div>
      <p className="hand line" aria-live="polite">{LINES[n]}</p>
      <button type="button" className={`btn squeeze ${jelly}`} onClick={() => setN(together ? 0 : n + 1)}>
        {together ? 'Again' : 'Hold my hand'}
      </button>
    </section>
  );
}
