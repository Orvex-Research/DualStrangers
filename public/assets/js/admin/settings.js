import { h, fill } from '../lib.js';
import { admin, settings, settingRow } from './core.js';
admin('Platform settings', 'settings.manage', async body => {
  const all = await settings(['platform', 'safety', 'network']);
  fill(body, [['platform', 'Platform'], ['safety', 'Safety and retention'], ['network', 'Video connections']].map(([k, title]) => h('section.panel', h('h2', title), all.filter(s => s.section === k).map(s => settingRow(s)))));
});
