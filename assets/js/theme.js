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
export function applyTheme(value, remember = true) {
  const [a, g1, g2] = themeColors(value), s = document.documentElement.style;
  s.setProperty('--accent', a); s.setProperty('--on-accent', luminance(a) > .183 ? '#000' : '#fff'); s.setProperty('--g1', g1); s.setProperty('--g2', g2);
  if (remember) try { localStorage.setItem('ds-colors', JSON.stringify(['--accent', '--on-accent', '--g1', '--g2'].map(k => [k, s.getPropertyValue(k)]))); } catch { /* private mode */ } // read by early.js
}
