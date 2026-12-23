import { h, fill, act, toast, toError, AppError } from '../lib.js';
import { admin, rpc, sb } from './core.js';
const SLOTS = [
  ['icon', 'App icon', 'Shown in browser tabs, on phone home screens, in Google results and in this console. Use a square picture of at least 512 × 512.', 512, 512, 'cover'],
  ['logo', 'Header logo', 'Shown at the top of every page on a black background. Use a wide PNG with a transparent background, at least 120 pixels high.', 900, 168, 'contain'],
  ['share', 'Sharing picture', 'Shown when someone posts a link on Facebook, WhatsApp or X. Use 1200 × 630.', 1200, 630, 'cover'],
];
async function toPng(file, w, hgt, fit) {
  const img = await createImageBitmap(file).catch(() => { throw new AppError('IMG', 'That file is not a picture we can read. Use PNG, JPEG or WebP.'); });
  const k = fit === 'cover' ? Math.max(w / img.width, hgt / img.height) : Math.min(w / img.width, hgt / img.height, 4);
  const c = h('canvas', { width: fit === 'cover' ? w : Math.round(img.width * k), height: fit === 'cover' ? hgt : Math.round(img.height * k) }), x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
  x.drawImage(img, (c.width - img.width * k) / 2, (c.height - img.height * k) / 2, img.width * k, img.height * k);
  const blob = await new Promise(r => c.toBlob(r, 'image/png')); if (blob.size > 2097152) throw new AppError('IMG', 'That picture is too detailed. Use a simpler or smaller one.'); return blob;
}
admin('Branding', 'settings.manage', async body => {
  const { data: files } = await sb.storage.from('branding').list(), own = new Set((files ?? []).map(f => f.name));
  fill(body, h('p', 'Visitors see a new logo and icon the next time they open a page. Link previews and Google use the copy that is published once a day, and Google can take weeks to show it.'), SLOTS.map(([slot, title, help, w, hgt, fit]) => {
    const img = h('img', { alt: `Current ${title.toLowerCase()}`, class: slot }), show = () => { img.src = own.has(slot + '.png') ? sb.storage.from('branding').getPublicUrl(slot + '.png').data.publicUrl + '?v=' + Date.now() : `/assets/img/${slot}.png`; }; show();
    const file = h('input', { type: 'file', id: 'file-' + slot, accept: 'image/png,image/jpeg,image/webp', hidden: true, onchange: act(async () => {
      const f = file.files[0]; file.value = ''; if (!f) return;
      const { error } = await sb.storage.from('branding').upload(slot + '.png', await toPng(f, w, hgt, fit), { upsert: true, contentType: 'image/png', cacheControl: '60' }); if (error) throw toError(error);
      await rpc('admin_log_brand', { p_slot: slot, p_action: 'replace' }); own.add(slot + '.png'); show(); toast(`${title} changed.`);
    }) });
    return h('section.panel.brand-row', h('div.brand-view', img), h('div', h('h2', title), h('p', help), h('div.row', h('label.button.primary', { for: 'file-' + slot, tabindex: 0, role: 'button', onkeydown: e => { if (['Enter', ' '].includes(e.key)) { e.preventDefault(); file.click(); } } }, 'Upload new'), file,
      h('button', { type: 'button', onclick: act(async () => { const { error } = await sb.storage.from('branding').remove([slot + '.png']); if (error) throw toError(error); await rpc('admin_log_brand', { p_slot: slot, p_action: 'restore' }); own.delete(slot + '.png'); show(); toast('Original restored.'); }) }, 'Restore original'))));
  }));
});
