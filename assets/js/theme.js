// Colour themes. Chosen under Admin → Appearance. [name, button, glow 1, glow 2]
export const THEMES = {
  ocean: ['Ocean Violet', '#0071e3', '#0a6cff', '#a742f0'], sunset: ['Sunset', '#c9341f', '#ff7a18', '#ff2d78'], emerald: ['Emerald', '#0a7547', '#10b981', '#0ea5e9'], rose: ['Rose Gold', '#c02650', '#ff8fa3', '#ffb56b'],
  midnight: ['Midnight', '#3b5bdb', '#2745c9', '#5b21b6'], aurora: ['Aurora', '#0b7285', '#22d3a5', '#7c3aed'], lava: ['Lava', '#c2410c', '#ff4d00', '#c4001d'], candy: ['Cotton Candy', '#b52f97', '#ff7ad9', '#6cc0ff'],
  royal: ['Royal', '#6741d9', '#7c3aed', '#2563eb'], mint: ['Mint', '#08775a', '#5eead4', '#3b82f6'], gold: ['Gold', '#8d5b00', '#f5a50b', '#e2582f'], berry: ['Berry', '#a61e4d', '#d1206a', '#7e22ce'],
  arctic: ['Arctic', '#1864ab', '#7dd3fc', '#818cf8'], forest: ['Forest', '#287a36', '#1f9d4d', '#a3c614'], neon: ['Neon', '#7048e8', '#00e5c8', '#f15bb5'], coral: ['Coral', '#c92a2a', '#ff6b6b', '#38c6bb'],
  peach: ['Peach', '#b8430f', '#fdac6b', '#f472b6'], steel: ['Steel', '#495057', '#64748b', '#9aa8bd'], lagoon: ['Lagoon', '#0b7285', '#06b6d4', '#14b8a6'], galaxy: ['Galaxy', '#862e9c', '#4338ca', '#db2777'],
};
const HEX = /^#[0-9a-f]{6}$/i;
export function themeColors(value) {
  if (typeof value === 'string' && value.startsWith('custom:')) { const c = value.slice(7).split(','); if (c.length === 3 && c.every(x => HEX.test(x))) return c; }
  return (THEMES[value] ?? THEMES.ocean).slice(1);
}
export const luminance = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
// Deep, clean versions of the two gradient colours, for large surfaces with white text.
// Each is as bright as white text allows. Orange leans to red, since dark orange is brown,
// and the second hue stays near the first, since opposite colours turn grey in between.
const toLch = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), [l, m, s] = [.4122 * r + .5363 * g + .0514 * b, .2119 * r + .6807 * g + .1074 * b, .0883 * r + .2817 * g + .63 * b].map(Math.cbrt), a = 1.978 * l - 2.4286 * m + .4506 * s, c = .0259 * l + .7828 * m - .8087 * s; return [.2105 * l + .7936 * m - .0041 * s, Math.hypot(a, c), (Math.atan2(c, a) * 180 / Math.PI + 360) % 360]; };
const toHex = (L, C, H) => { for (; ; C -= .006) { const t = H * Math.PI / 180, a = C * Math.cos(t), b = C * Math.sin(t), [l, m, s] = [L + .3963 * a + .2158 * b, L - .1056 * a - .0639 * b, L - .0895 * a - 1.2915 * b].map(x => x ** 3), rgb = [4.0767 * l - 3.3077 * m + .231 * s, -1.2684 * l + 2.6098 * m - .3413 * s, -.0042 * l - .7034 * m + 1.7076 * s]; if (C <= 0 || rgb.every(v => v > -.002 && v < 1.002)) return '#' + rgb.map(v => Math.round(255 * Math.min(1, Math.max(0, v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055))).toString(16).padStart(2, '0')).join(''); } };
export function deep(g1, g2) {
  const warm = h => h > 34 && h < 112 ? 31 + (h - 34) * .14 : h, make = (c, h) => { let L = .66, hex; do { hex = toHex(L, c < .06 ? .09 : Math.max(.17, Math.min(.25, c * 1.2)), h); L -= .01; } while (1.05 / (luminance(hex) + .05) < 4.6); return hex; };
  const a = toLch(g1), b = toLch(g2), h1 = a[1] < .06 ? 255 : warm(a[2]); let h2 = b[1] < .06 ? 255 : warm(b[2]); const d = ((h2 - h1 + 540) % 360) - 180; if (Math.abs(d) > 85) h2 = (h1 + Math.sign(d) * 85 + 360) % 360;
  return [make(a[1], h1), make(b[1], h2)];
}
export function applyTheme(value, remember = true) {
  const [a, g1, g2] = themeColors(value), s = document.documentElement.style;
  s.setProperty('--accent', a); s.setProperty('--on-accent', luminance(a) > .183 ? '#000' : '#fff'); s.setProperty('--g1', g1); s.setProperty('--g2', g2); const [d1, d2] = deep(g1, g2); s.setProperty('--d1', d1); s.setProperty('--d2', d2);
  if (remember) try { localStorage.setItem('ds-colors', JSON.stringify(['--accent', '--on-accent', '--g1', '--g2', '--d1', '--d2'].map(k => [k, s.getPropertyValue(k)]))); } catch { /* private mode */ } // read by early.js
}
