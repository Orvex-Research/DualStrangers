// Two kinds of ads. Google's stay on the home pages, because Google forbids them on chat screens.
// The site's own ad may appear between two chats.
import { h, fill, act, toast } from '../lib.js';
import { admin, settings, settingRow } from './core.js';
import { dropPicture, ownPictures, pickButton, pictureUrl, putPicture } from './picture.js';
admin('Ads', 'settings.manage', async body => {
  const all = await settings('ads'); if (!all.length) return fill(body, h('p.callout', h('strong', 'Database update needed. '), 'Run supabase/update-6.sql in the Supabase SQL Editor, then reload this page.'));
  const of = k => all.find(s => s.key === k)?.value, own = await ownPictures(), preview = h('div.ad-preview'), rows = keys => keys.map(k => settingRow(all.find(s => s.key === k), draw));
  const picture = h('div.setting', h('div', h('strong', 'Picture'), h('small', 'Optional. 1200 × 675 works best.')), h('div.row', pickButton('file-ad', 'Upload', async f => { await putPicture('ad', f, 1200, 675, 'cover'); own.add('ad.png'); draw(); toast('Picture saved.'); }), h('button', { type: 'button', onclick: act(async () => { await dropPicture('ad'); own.delete('ad.png'); draw(); toast('Picture removed.'); }) }, 'Remove')));
  function draw() {
    const link = String(of('own_ad_link') ?? ''), ready = of('own_ad_title') || own.has('ad.png');
    fill(preview, h('small', 'Sponsored'), own.has('ad.png') && h('img', { src: pictureUrl('ad'), alt: '' }), h('strong', of('own_ad_title') || (own.has('ad.png') ? '' : 'Your heading')), of('own_ad_text') && h('p', of('own_ad_text')), link && h('span.button', of('own_ad_button') || 'Learn more'), h('span.button.primary', 'Close and meet someone'),
      link && !link.startsWith('https://') && h('p.callout', 'The link must begin with https://, so the button is hidden.'), of('own_ad_enabled') && !ready && h('p.callout', 'Add a heading or a picture. Until then nothing is shown.'));
  }
  draw();
  fill(body, h('section.panel', h('h2', 'Google AdSense'), h('p', 'Only the home pages carry Google ads. Google does not allow them on screens made for private communication, and showing them there can close your account. Visitors in Europe see none for now.'), rows(['adsense_home', 'adsense_slot'])),
    h('div.cols', h('section.panel', h('h2', 'Your own ad, between chats'), h('p', 'For your own business or a sponsor who pays you directly. Never put Google or other ad network code here. It is not shown during a call.'), rows(['own_ad_enabled', 'own_ad_on_start', 'own_ad_skips', 'own_ad_people', 'own_ad_wait'])),
      h('section.panel', h('h2', 'What it shows'), picture, rows(['own_ad_title', 'own_ad_text', 'own_ad_button', 'own_ad_link']), h('h3', 'Preview'), preview)));
});
