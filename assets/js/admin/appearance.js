import { h, fill, act, toast } from '../lib.js';
import { admin, rpc, settings } from './core.js';
import { THEMES, themeColors, applyTheme } from '../theme.js';
admin('Appearance', 'settings.manage', async body => {
  const s = (await settings('appearance')).find(x => x.key === 'theme'); if (!s) return fill(body, h('p.callout', 'Run supabase/update-1.sql in the Supabase SQL Editor first.'));
  let now = s.value; const grid = h('div.themes'), inputs = themeColors(now).map((c, i) => h('input', { type: 'color', value: c, 'aria-label': ['Buttons', 'First light', 'Second light'][i] }));
  const save = async v => { await rpc('admin_set_setting', { p_key: 'theme', p_value: v }); now = v; applyTheme(v); themeColors(v).forEach((c, i) => { inputs[i].value = c; }); draw(); toast('Colours changed everywhere. Open pages follow within about 20 seconds.'); };
  const draw = () => fill(grid, Object.entries(THEMES).map(([k, [name, a, g1, g2]]) => { const sw = h('span.swatch'), dot = h('i.dot'); sw.style.background = `radial-gradient(circle at 20% 15%, ${g1}, transparent 70%), radial-gradient(circle at 85% 90%, ${g2}, transparent 70%), #0b0b0d`; dot.style.background = a; return h('button.theme', { type: 'button', 'aria-pressed': String(now === k), onclick: act(() => save(k)) }, sw, dot, name); }));
  draw(); fill(body, h('section.panel', h('h2', `Gradients (${Object.keys(THEMES).length})`), grid), h('section.panel', h('h2', 'Your own colours'), h('div.row', ['Buttons', 'First light', 'Second light'].map((l, i) => h('label.check', inputs[i], l)), h('button.primary', { type: 'button', onclick: act(() => save('custom:' + inputs.map(i => i.value).join(','))) }, 'Use these colours')), h('p', h('small', 'Button text turns black or white by itself, so it stays readable.'))));
});
