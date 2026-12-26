// Guest session, RPC calls and the visitor's private realtime channel.
import config from '/config.js';
import { AppError, toError, h } from './lib.js';
import { captchaOptions } from './captcha.js';

export const sb = supabase.createClient(config.url, config.key, { auth: { storageKey: 'ds-guest', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
export const bus = new EventTarget();
export const on = (event, fn) => bus.addEventListener(event, e => fn(e.detail));
const emit = (event, detail) => bus.dispatchEvent(new CustomEvent(event, { detail }));
export const state = { boot: null, me: null, seeking: 'any', badges: {} };
let token = null, channel = null, beat = null;
sb.auth.onAuthStateChange((_e, s) => { token = s?.access_token ?? null; });

export async function rpc(name, args) {
  const { data, error } = await sb.rpc(name, args);
  if (error) throw toError(error);
  return data;
}
// Survives the page being closed; used to leave a call politely.
export const beacon = (name, args) => token && fetch(`${config.url}/rest/v1/rpc/${name}`, { method: 'POST', keepalive: true, body: JSON.stringify(args),
  headers: { apikey: config.key, authorization: `Bearer ${token}`, 'content-type': 'application/json' } }).catch(() => {});
export const avatarUrl = path => path ? sb.storage.from('avatars').getPublicUrl(path).data.publicUrl : null;
export const prefs = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('ds-pref-' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('ds-pref-' + k, JSON.stringify(v)); } catch { /* private mode */ } } };

export async function boot() {
  if (config.problem) { console.error(config.problem); throw new AppError('NOT_CONFIGURED', 'This site is still being set up. Please come back soon.'); }
  return state.boot ??= await rpc('bootstrap');
}
export async function hasSession() { return !!(await sb.auth.getSession()).data.session; }

let entering;
// Pages without a chat or support do without the live connection; the heartbeat is enough there.
export const enter = (live = true) => entering ??= doEnter(live).catch(e => { entering = null; throw e; });
async function doEnter(live) {
  if (!await hasSession()) await signIn();
  try { apply(await rpc('enter')); }
  catch (e) {
    if (!['UNKNOWN', 'NOT_AUTHENTICATED'].includes(e.code)) throw e;
    // The stored guest no longer exists on the server (deleted or expired).
    await sb.auth.signOut({ scope: 'local' }); await signIn(); apply(await rpc('enter'));
  }
  if (live) await listen();
  beat ??= setInterval(async () => { try { setBadges(await rpc('heartbeat')); } catch { /* next beat retries */ } }, 30000);
  
  return state.me;
}
function apply(d) { state.me = d.profile; state.seeking = d.seeking; setBadges(d.badges); emit('me', state.me); }
export function setMe(profile) { state.me = { ...state.me, ...profile }; emit('me', state.me); }
function setBadges(b) { state.badges = b; emit('badges', b); }
export const refreshBadges = async () => { try { setBadges(await rpc('heartbeat')); } catch { /* offline */ } };

async function signIn() {
  const { data, error } = await sb.auth.signInAnonymously({ options: await captchaOptions() });
  if (error) throw toError(error);
  token = data.session.access_token;
}
async function listen() {
  await sb.realtime.setAuth();
  if (channel) return;
  let joined = false;
  channel = sb.channel('user:' + state.me.id, { config: { private: true } })
    .on('broadcast', { event: '*' }, m => emit(m.event, m.payload))
    .subscribe(s => { if (s === 'SUBSCRIBED') { if (joined) emit('resync'); joined = true; } });
}
export async function signOutLocal() { clearInterval(beat); await sb.removeAllChannels(); await sb.auth.signOut({ scope: 'local' }); }

export async function uploadAvatar(file) {
  if (!/^image\//.test(file.type)) throw new AppError('INVALID_AVATAR');
  const bmp = await createImageBitmap(file).catch(() => { throw new AppError('INVALID_AVATAR'); });
  // Redrawing crops to a square and drops hidden data such as GPS position.
  const side = Math.min(bmp.width, bmp.height), c = h('canvas', { width: 320, height: 320 });
  c.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 320, 320);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.86));
  const path = `${state.me.id}/${crypto.randomUUID()}.jpg`, old = state.me.avatar_path;
  const { error } = await sb.storage.from('avatars').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
  if (error) throw toError(error);
  await rpc('set_avatar', { p_path: path });
  if (old) await sb.storage.from('avatars').remove([old]);
  setMe({ avatar_path: path });
}
export async function removeAvatar() {
  const old = state.me.avatar_path; await rpc('set_avatar', { p_path: null });
  if (old) await sb.storage.from('avatars').remove([old]);
  setMe({ avatar_path: null });
}
export async function deleteAccount() {
  const { data, error } = await sb.storage.from('avatars').list(state.me.id);
  if (error) throw toError(error);
  if (data.length) { const r = await sb.storage.from('avatars').remove(data.map(f => `${state.me.id}/${f.name}`)); if (r.error) throw toError(r.error); }
  await rpc('delete_account'); await signOutLocal();
  Object.keys(localStorage).filter(k => k.startsWith('ds-')).forEach(k => localStorage.removeItem(k));
}
