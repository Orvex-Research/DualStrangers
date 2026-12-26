// Friendly placeholders, name circles and numbers that count up.
import { h, icon, num } from '../lib.js';
export const empty = (ic, title, text, ...more) => h('div.empty', h('div.empty-art', { 'aria-hidden': 'true' }, h('i'), h('i'), icon(ic)), h('strong', title), text && h('p', text), more);
export const initial = (name, on) => { const s = String(name ?? '?'), hue = [...s].reduce((a, c) => (a * 31 + c.codePointAt(0)) % 360, 7), a = h('span.face-dot', { class: on ? 'on' : '', 'aria-hidden': 'true' }, [...s][0]?.toUpperCase() ?? '?'); a.style.setProperty('--h', hue); return a; };
const last = new Map(), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export function count(key, n) {
  const b = h('b', num(n)), from = last.get(key) ?? 0; last.set(key, n);
  if (typeof n !== 'number' || from === n || calm || document.visibilityState !== 'visible') return b;
  const t0 = performance.now(), step = t => { const k = Math.min(1, (t - t0) / 700), e = 1 - (1 - k) ** 3; b.textContent = num(Math.round(from + (n - from) * e)); if (k < 1) requestAnimationFrame(step); };
  b.textContent = num(from); requestAnimationFrame(step); return b;
}
// True the first time an id is seen, so that only new arrivals slide in.
export const arrivals = () => { let seen = null; return ids => { const fresh = new Set(seen ? ids.filter(i => !seen.has(i)) : []); seen = new Set(ids); return fresh; }; };
