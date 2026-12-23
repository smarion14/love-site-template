import net from 'node:net';

const DAY = 24 * 3600 * 1000;

// One home or phone gets a whole /64 of IPv6 addresses, so count the network, not the address.
function addressKey(ip = '') {
  if (!net.isIPv6(ip) || ip.includes('.')) return ip;
  const [head, tail] = ip.split('%')[0].split('::');
  const a = head ? head.split(':') : [];
  const b = tail ? tail.split(':') : [];
  const full = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return full.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':');
}

// Guards a login form. Only failed tries count.
// Per address: `tries` failures lock it for `lockMs`, and every further lockout lasts twice as long, up to a day.
// dailyTotal: failures allowed per day from all addresses together, for a passcode short enough to guess
// from many addresses at once. One address only adds its first two lockouts to that total, so a single
// stranger cannot use it up and lock everyone out. Kept in memory, so a restart clears it.
export function createLimiter({ tries = 10, lockMs = 15 * 60 * 1000, dailyTotal = Infinity, now = Date.now } = {}) {
  const seen = new Map();
  let day = { n: 0, ends: 0 };
  return {
    // seconds to wait before trying again, 0 when allowed
    retryAfter(ip) {
      const t = now();
      const own = (seen.get(addressKey(ip))?.until ?? 0) - t;
      const all = day.n >= dailyTotal ? day.ends - t : 0;
      return Math.max(0, Math.ceil(Math.max(own, all) / 1000));
    },
    fail(ip) {
      const t = now();
      if (t >= day.ends) day = { n: 0, ends: t + DAY };
      const key = addressKey(ip);
      let e = seen.get(key);
      if (!e || t - e.last > 2 * DAY) e = { n: 0, locks: 0, until: 0 };
      if (e.locks < 2) day.n += 1;
      e.last = t;
      e.n += 1;
      if (e.n >= tries) {
        e.until = t + Math.min(DAY, lockMs * 2 ** e.locks);
        e.locks += 1;
        e.n = 0;
      }
      // re-insert so the map stays in last-used order, and drop the oldest when it grows large
      seen.delete(key);
      seen.set(key, e);
      if (seen.size > 5000) seen.delete(seen.keys().next().value);
    },
    clear(ip) {
      seen.delete(addressKey(ip));
    }
  };
}
