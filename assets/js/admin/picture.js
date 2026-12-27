// Turns any picture into a PNG of the right size, and offers upload and removal for one place on the site.
import { h, act, toError, AppError } from '../lib.js';
import { rpc, sb } from './core.js';
export async function toPng(file, w, hgt, fit) {
  const img = await createImageBitmap(file).catch(() => { throw new AppError('IMG', 'That file is not a picture we can read. Use PNG, JPEG or WebP.'); });
  const k = fit === 'cover' ? Math.max(w / img.width, hgt / img.height) : Math.min(w / img.width, hgt / img.height, 4);
  const c = h('canvas', { width: fit === 'cover' ? w : Math.round(img.width * k), height: fit === 'cover' ? hgt : Math.round(img.height * k) }), x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
  x.drawImage(img, (c.width - img.width * k) / 2, (c.height - img.height * k) / 2, img.width * k, img.height * k);
  const blob = await new Promise(r => c.toBlob(r, 'image/png')); if (blob.size > 2097152) throw new AppError('IMG', 'That picture is too detailed. Use a simpler or smaller one.'); return blob;
}
export const ownPictures = async () => new Set(((await sb.storage.from('branding').list()).data ?? []).map(f => f.name));
export async function putPicture(slot, file, w, hgt, fit) {
  const { error } = await sb.storage.from('branding').upload(slot + '.png', await toPng(file, w, hgt, fit), { upsert: true, contentType: 'image/png', cacheControl: '60' }); if (error) throw toError(error);
  await rpc('admin_log_brand', { p_slot: slot, p_action: 'replace' });
}
export async function dropPicture(slot) { const { error } = await sb.storage.from('branding').remove([slot + '.png']); if (error) throw toError(error); await rpc('admin_log_brand', { p_slot: slot, p_action: 'restore' }); }
export const pictureUrl = slot => sb.storage.from('branding').getPublicUrl(slot + '.png').data.publicUrl + '?v=' + Date.now();
export function pickButton(id, label, onfile) {
  const file = h('input', { type: 'file', id, accept: 'image/png,image/jpeg,image/webp', hidden: true, onchange: act(async () => { const f = file.files[0]; file.value = ''; if (f) await onfile(f); }) });
  return [h('label.button.primary', { for: id, tabindex: 0, role: 'button', onkeydown: e => { if (['Enter', ' '].includes(e.key)) { e.preventDefault(); file.click(); } } }, label), file];
}
