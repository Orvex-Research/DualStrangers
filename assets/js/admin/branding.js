import { h, fill, act, toast } from '../lib.js';
import { admin } from './core.js';
import { dropPicture, ownPictures, pickButton, pictureUrl, putPicture } from './picture.js';
const SLOTS = [
  ['icon', 'App icon', 'Shown in browser tabs, on phone home screens, in Google results and in this console. Use a square picture of at least 512 × 512.', 512, 512, 'cover'],
  ['logo', 'Header logo', 'Shown at the top of every page on a black background. Use a wide PNG with a transparent background, at least 120 pixels high.', 900, 168, 'contain'],
  ['share', 'Sharing picture', 'Shown when someone posts a link on Facebook, WhatsApp or X. Use 1200 × 630.', 1200, 630, 'cover'],
];
admin('Branding', 'settings.manage', async body => {
  const own = await ownPictures();
  fill(body, h('p', 'Visitors see a new logo and icon the next time they open a page. Link previews and Google use the copy that is published once a day, and Google can take weeks to show it.'), SLOTS.map(([slot, title, help, w, hgt, fit]) => {
    const img = h('img', { alt: `Current ${title.toLowerCase()}`, class: slot }), show = () => { img.src = own.has(slot + '.png') ? pictureUrl(slot) : `/assets/img/${slot}.png`; }; show();
    return h('section.panel.brand-row', h('div.brand-view', img), h('div', h('h2', title), h('p', help), h('div.row', pickButton('file-' + slot, 'Upload new', async f => { await putPicture(slot, f, w, hgt, fit); own.add(slot + '.png'); show(); toast(`${title} changed.`); }),
      h('button', { type: 'button', onclick: act(async () => { await dropPicture(slot); own.delete(slot + '.png'); show(); toast('Original restored.'); }) }, 'Restore original'))));
  }));
});
