// Two photos tied by a Verlet string. Pure maths, no DOM: the component reads ph[] and path().
export class TiedSim {
  constructor({ W, H, w, h, reduce = false }) {
    this.reduce = reduce;
    this.ph = [
      { x: 0, y: 0, r: -6, rest: -6, tilt: 0, s: 1, drag: false },
      { x: 0, y: 0, r: 5, rest: 5, tilt: 0, s: 1, drag: false }
    ];
    this.top = 1;
    this.resize(W, H, w, h);
  }

  anchor(i) {
    const p = this.ph[i];
    return { x: p.x + this.w / 2, y: p.y + 4 };
  }

  clamp(p) {
    p.x = Math.min(Math.max(p.x, 0), Math.max(0, this.W - this.w));
    // keep clear of the "Tied together" strip that hangs over the top of the board
    p.y = Math.min(Math.max(p.y, 52), Math.max(52, this.H - this.h));
  }

  // start side by side near the middle so a drag across the stage pulls the string taut
  resize(W, H, w, h) {
    Object.assign(this, { W, H, w, h });
    const [A, B] = this.ph;
    A.x = W / 2 - w - 60; A.y = 60;
    B.x = W / 2 + 60; B.y = 120;
    this.clamp(A);
    this.clamp(B);
    const a = this.anchor(0), b = this.anchor(1);
    // 25% longer than the gap so it sags
    this.L = Math.max(220, Math.hypot(b.x - a.x, b.y - a.y) * 1.25);
    this.pts = Array.from({ length: 24 }, (_, i) => {
      const t = i / 23, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      return { x, y, px: x, py: y };
    });
  }

  down(i, x, y) {
    const p = this.ph[i];
    Object.assign(p, { drag: true, ox: x - p.x, oy: y - p.y, lx: x });
    this.top = i;
  }

  move(i, x, y) {
    const p = this.ph[i];
    if (!p.drag) return;
    p.x = x - p.ox;
    p.y = y - p.oy;
    this.clamp(p);
    p.tilt = Math.max(-15, Math.min(15, (x - p.lx) * 0.8));
    p.lx = x;
  }

  up(i) {
    this.ph[i].drag = false;
  }

  step() {
    const { ph, pts } = this;
    const d = ph[0].drag ? 0 : ph[1].drag ? 1 : -1;
    if (d >= 0) {
      const o = 1 - d, a = this.anchor(d), b = this.anchor(o);
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (dist > this.L) {
        // string is taut: tug the other photo along
        const k = (dist - this.L) / dist, dx = (a.x - b.x) * k, dy = (a.y - b.y) * k;
        ph[o].x += dx;
        ph[o].y += dy;
        this.clamp(ph[o]);
        ph[o].tilt = Math.max(-12, Math.min(12, dx * 1.5));
        // other photo pinned by a wall: hold the dragged one at string length
        const a2 = this.anchor(d), b2 = this.anchor(o), d2 = Math.hypot(a2.x - b2.x, a2.y - b2.y);
        if (d2 > this.L) {
          const k2 = this.L / d2;
          ph[d].x = b2.x + (a2.x - b2.x) * k2 - this.w / 2;
          ph[d].y = b2.y + (a2.y - b2.y) * k2 - 4;
        }
      }
    }
    for (const p of ph) {
      p.tilt *= 0.9;
      p.r += (p.rest + p.tilt - p.r) * 0.2;
      // picked-up photo swells
      p.s += ((p.drag ? 1.06 : 1) - p.s) * 0.25;
    }

    const N = pts.length, a0 = this.anchor(0), b0 = this.anchor(1);
    // photos close together take up the slack, so the string doesn't hang down over a face
    const seg = Math.min(this.L, Math.hypot(b0.x - a0.x, b0.y - a0.y) * 1.25 + 16) / (N - 1);
    for (let i = 1; i < N - 1; i++) {
      const q = pts[i];
      // reduced motion: heavy damping, so the string hangs smoothly without swinging
      const keep = this.reduce ? 0.8 : 0.97;
      const vx = (q.x - q.px) * keep, vy = (q.y - q.py) * keep;
      q.px = q.x; q.py = q.y;
      q.x += vx;
      q.y += vy + 0.5;
    }
    const pin = () => { pts[0].x = a0.x; pts[0].y = a0.y; pts[N - 1].x = b0.x; pts[N - 1].y = b0.y; };
    for (let it = 0; it < 12; it++) {
      pin();
      for (let i = 0; i < N - 1; i++) {
        const p = pts[i], q = pts[i + 1];
        const dx = q.x - p.x, dy = q.y - p.y, dist = Math.hypot(dx, dy) || 0.001, diff = (dist - seg) / dist;
        const wp = i === 0 ? 0 : i + 1 === N - 1 ? 1 : 0.5, wq = i === 0 ? 1 : i + 1 === N - 1 ? 0 : 0.5;
        p.x += dx * diff * wp; p.y += dy * diff * wp;
        q.x -= dx * diff * wq; q.y -= dy * diff * wq;
      }
    }
    pin();
  }

  path() {
    const { pts } = this, f = (n) => n.toFixed(1), N = pts.length;
    let d = `M${f(pts[0].x)} ${f(pts[0].y)}`;
    for (let i = 1; i < N - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      d += ` Q${f(p.x)} ${f(p.y)} ${f((p.x + q.x) / 2)} ${f((p.y + q.y) / 2)}`;
    }
    return `${d} L${f(pts[N - 1].x)} ${f(pts[N - 1].y)}`;
  }
}
