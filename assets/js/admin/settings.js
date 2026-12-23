import { h, fill } from '../lib.js';
import { admin, sb, settings, settingRow } from './core.js';
admin('Platform settings', 'settings.manage', async body => {
  const all = await settings(['platform', 'sharing', 'filter', 'safety', 'network']);
  const { data: old } = await sb.from('platform_settings').select('key').eq('key', 'theme');
  fill(body, !old?.length && h('p.callout', h('strong', 'Database update needed. '), 'Run supabase/update-1.sql in the Supabase SQL Editor to turn on the new features.'), [['platform', 'Platform'], ['sharing', 'Photos and voice notes'], ['filter', 'Bad words'], ['safety', 'Safety and retention'], ['network', 'Video connections']].map(([k, title]) => all.some(s => s.section === k) && h('section.panel', h('h2', title), all.filter(s => s.section === k).map(s => settingRow(s)))));
});
