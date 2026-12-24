export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** 프레임 길이와 상관없이 같은 빠르기로 따라가게 하는 이번 프레임의 몫 */
export const ease = (k, dt) => 1 - Math.exp(-k * dt);
export const damp = (a, b, k, dt) => lerp(a, b, ease(k, dt));
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

/** 2D 값 노이즈 (0..1). px, py 를 주면 그 주기로 이어진다. */
export function noise2(x, y, px = 0, py = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const f = (t) => t * t * (3 - 2 * t);
  const u = f(x - xi), v = f(y - yi);
  const w = (n, p) => (p ? ((n % p) + p) % p : n);
  const h = (i, j) => hash(w(xi + i, px), w(yi + j, py));
  return lerp(lerp(h(0, 0), h(1, 0), u), lerp(h(0, 1), h(1, 1), u), v);
}
