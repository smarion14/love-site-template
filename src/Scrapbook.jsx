import { useEffect, useRef, useState } from 'react';
import { Corners, Heart, TAPE } from './bits.jsx';
import { buildLeaves } from './pages.js';

const TURN_MS = 900;
const ROT = [-3, 2.5, -2, 3, -1.5, 2];

// one page per view on phones, a two-page spread otherwise
function useSingle() {
  const q = '(max-width: 720px)';
  const [single, setSingle] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setSingle(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return single;
}

export default function Scrapbook({ photos, partnerName, since }) {
  const single = useSingle();
  const leaves = buildLeaves(photos, single);
  const L = leaves.length;
  const [turned, setTurned] = useState(0); // sheets turned; 0 = closed
  const [flipping, setFlipping] = useState(-1); // sheet mid-turn, drawn on top
  const [landed, setLanded] = useState(-1); // sheet that has just come down
  const busy = useRef(false);
  const timers = useRef([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  // switching between phone and spread layouts rebuilds the sheets: start closed
  useEffect(() => setTurned(0), [single]);

  function go(step) {
    if (busy.current) return;
    const next = turned + step;
    if (next < 0 || next > L) return;
    busy.current = true;
    const sheet = step > 0 ? turned : turned - 1;
    setFlipping(sheet);
    setLanded(-1);
    setTurned(next);
    timers.current.push(setTimeout(() => { setFlipping(-1); setLanded(sheet); busy.current = false; }, TURN_MS));
  }

  const sinceLabel = new Date(since).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const page = (p) => <Page p={p} partnerName={partnerName} sinceLabel={sinceLabel} />;

  return (
    <div className="scrapbook">
      <div className={`book-view ${single ? 'single' : ''}`}>
        <div className={`book ${turned === 0 ? 'closed' : ''}`}>
          {/* the edges of the stacked sheets: they move from right to left as the book is read */}
          <i className="edges left" aria-hidden="true" style={{ '--n': turned }} />
          <i className="edges right" aria-hidden="true" style={{ '--n': L - turned }} />
          <i className="stitches" aria-hidden="true" />
          <div className="board">
            <p className="hand board-note">to be continued, always.</p>
          </div>
          {leaves.map((lf, j) => (
            <div
              key={j}
              className={`leaf ${j < turned ? 'turned' : ''} ${j === flipping ? 'flipping' : ''} ${j === landed ? 'landed' : ''}`}
              // a turn only ever shows the sheets next to it: don't paint the others
              style={{ zIndex: j === flipping ? L + 5 : j < turned ? j + 1 : L - j, visibility: j < turned - 2 || j > turned + 1 ? 'hidden' : undefined }}
              aria-hidden={j !== turned && j !== turned - 1}
            >
              <div className="leaf-face leaf-front">{page(lf.front)}</div>
              <div className="leaf-face leaf-back">{lf.back ? page(lf.back) : <div className="bpage blank" />}</div>
            </div>
          ))}
          {turned === 0 ? (
            <button type="button" className="turn open" onClick={() => go(1)} aria-label="Open the scrapbook" />
          ) : (
            <>
              <button type="button" className="turn prev" onClick={() => go(-1)} aria-label={turned === 1 ? 'Close the scrapbook' : 'Previous page'}>
                <span aria-hidden="true">‹</span>
              </button>
              <button type="button" className="turn next" onClick={() => go(1)} aria-label="Next page" disabled={turned === L}>
                <span aria-hidden="true">›</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Page({ p, partnerName, sinceLabel }) {
  if (p.kind === 'cover') {
    return (
      <div className="bpage cover">
        <span className="cover-label">
          <span className="display cover-title">us.</span>
          <span className="hand cover-sub">a scrapbook</span>
          <Corners />
        </span>
        <Heart size={30} className="cover-heart" />
        <span className="hand cover-hint">tap to open</span>
      </div>
    );
  }
  if (p.kind === 'inside') {
    return (
      <div className="bpage inside">
        <p className="hand dedication">For {partnerName},<br />every page of this is you and me.</p>
        <p className="hand since">since {sinceLabel}</p>
      </div>
    );
  }
  if (p.kind === 'end') {
    return (
      <div className="bpage inside">
        <Heart size={36} />
        <p className="hand dedication">more pages soon…</p>
      </div>
    );
  }
  return (
    <div className="bpage photos">
      {p.photos.map((ph, i) => {
        const n = p.start + i;
        const cornered = n % 3 === 1; // most photos are taped down, every third one sits in paper corners
        return (
          <figure key={ph.id} className={`pp ${cornered ? 'cornered' : ''}`} style={{ '--r': `${ROT[n % ROT.length]}deg` }}>
            {cornered ? <Corners /> : <span className="tape" aria-hidden="true" style={{ backgroundColor: TAPE[n % TAPE.length] }} />}
            <img
              src={ph.url} alt={ph.caption || `Photo ${n + 1}`} draggable="false"
              onLoad={(e) => e.target.classList.toggle('tall', e.target.naturalHeight > e.target.naturalWidth * 1.3)}
            />
            {ph.date && <figcaption className="hand">{ph.date}</figcaption>}
          </figure>
        );
      })}
    </div>
  );
}
