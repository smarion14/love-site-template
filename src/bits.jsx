import { useId } from 'react';

export const TAPE = ['rgba(247,198,199,.88)', 'rgba(251,227,161,.92)', 'rgba(205,232,213,.92)', 'rgba(207,224,245,.92)'];

// four paper corners that hold a photo by its edges, the way old albums do
export function Corners() {
  return ['tl', 'tr', 'bl', 'br'].map((c) => <i key={c} className={`corner ${c}`} aria-hidden="true" />);
}

export const HEART = 'M12 21s-7.5-4.6-10-9.3C.4 8.5 2.2 4 6.3 4c2.2 0 3.7 1.3 4.7 2.8C12 5.3 13.5 4 15.7 4c4.1 0 5.9 4.5 4.3 7.7C19.5 16.4 12 21 12 21z';

export function Heart({ size = 24, className, style, fill = 'var(--accent)' }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" className={className} style={{ fill, ...style }}>
      <path d={HEART} />
    </svg>
  );
}

// four noise maps the .boil animation swaps between, so hand-drawn lines wobble like redrawn frames
export function BoilDefs() {
  return (
    <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
      {[1, 2, 3, 4].map((seed) => (
        <filter key={seed} id={`boil${seed}`} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed={seed} result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.5" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      ))}
      {/* ragged edge for torn paper panels */}
      <filter id="torn" x="-3%" y="-3%" width="106%" height="106%">
        <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="3" seed="7" result="noise" />
        <feDisplacementMap in="SourceGraphic" in2="noise" scale="9" xChannelSelector="R" yChannelSelector="G" />
      </filter>
      {/* the white core that shows where coloured paper tears: same rip, different fibres */}
      <filter id="torn-core" x="-3%" y="-3%" width="106%" height="106%">
        <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="3" seed="19" result="noise" />
        <feDisplacementMap in="SourceGraphic" in2="noise" scale="10" xChannelSelector="R" yChannelSelector="G" />
      </filter>
      {/* small labels need a wider margin around them, or the rip gets cut off */}
      <filter id="torn-small" x="-6%" y="-25%" width="112%" height="150%">
        <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="3" seed="4" result="noise" />
        <feDisplacementMap in="SourceGraphic" in2="noise" scale="7" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
}

// "you" and "me" tied by a string with a heart knot; the string draws itself in.
// With photos, each circle shows one (top-anchored so faces in tall shots stay in frame) and the name moves below.
export function TiedCircles({ className, you, me }) {
  const id = useId().replace(/:/g, '');
  const photos = you || me;
  const labelY = photos ? 176 : 104;
  const face = (href, cx, key) =>
    href && (
      <g key={key}>
        <clipPath id={`${id}${key}`}><circle cx={cx} cy="96" r="43" /></clipPath>
        <image href={href} x={cx - 44} y="52" width="88" height="88" preserveAspectRatio="xMidYMin slice" clipPath={`url(#${id}${key})`} />
      </g>
    );
  return (
    <svg className={className} role="img" aria-label="Two circles, you and me, tied together by a string with a heart in the middle" viewBox={`0 0 320 ${photos ? 196 : 180}`}>
      <circle cx="52" cy="96" r="44" fill="var(--pink)" />
      <circle cx="268" cy="96" r="44" fill="var(--butter)" />
      {face(you, 52, 'you')}
      {face(me, 268, 'me')}
      {/* only the drawn lines boil; the photos stay still */}
      <g className="boil">
        <path className="draw" d="M96 96 C 128 40, 144 150, 160 92 S 196 44, 224 96" fill="none" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" />
        <circle cx="52" cy="96" r="44" fill="none" stroke="var(--ink)" strokeWidth="3" />
        <circle cx="268" cy="96" r="44" fill="none" stroke="var(--ink)" strokeWidth="3" />
        <path className="knot" d="M160 104s-12-7.4-16-14.9c-2.6-5.1.3-12.3 6.9-12.3 3.5 0 5.9 2.1 7.5 4.5 1.6-2.4 4-4.5 7.5-4.5 6.6 0 9.5 7.2 6.9 12.3-4 7.5-12.8 14.9-12.8 14.9z" fill="var(--accent)" stroke="var(--ink)" strokeWidth="2.5" />
        <text x="52" y={labelY} textAnchor="middle" fontFamily="Caveat, cursive" fontSize="28" fontWeight="700" fill="var(--ink)">you</text>
        <text x="268" y={labelY} textAnchor="middle" fontFamily="Caveat, cursive" fontSize="28" fontWeight="700" fill="var(--ink)">me</text>
      </g>
    </svg>
  );
}

// six small hearts flying out from the centre of their parent
const BURST = [[-110, -70, -30, 'var(--accent)'], [110, -70, 30, '#F2A7A4'], [-150, 10, -50, '#F6CF6B'], [150, 10, 50, 'var(--accent)'], [-60, -110, -15, '#F6CF6B'], [60, -110, 15, '#F2A7A4']];
export function Burst() {
  return BURST.map(([dx, dy, rot, fill], i) => (
    <Heart key={i} size={20} className="burst" fill={fill} style={{ '--dx': `${dx}px`, '--dy': `${dy}px`, '--rot': `${rot}deg` }} />
  ));
}
