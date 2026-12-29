// Header, footer, notifications, support invitations and the profile form.
import { h, fill, icon, $, toast, dialog, field, select, act, toError, when, num, AppError, LANG_BASE } from './lib.js';
import { applyTheme } from './theme.js';
import { startAnalytics } from './analytics.js';
import { startMotion } from './motion.js';
import './i18n.js';
import { sb, state, on, boot, enter, hasSession, rpc, setMe, avatarUrl, uploadAvatar, removeAvatar, refreshBadges } from './api.js';

export const mark = () => h('span.mark', { 'aria-hidden': 'true' }, h('i'), h('i'));

export function avatar(p, cls = '') {
  const url = avatarUrl(p?.avatar_path);
  return url ? h('img.avatar', { src: url, alt: '', class: cls, loading: 'lazy' }) : h('span.avatar', { class: cls, 'aria-hidden': 'true' }, (p?.display_name ?? '?').trim().charAt(0).toUpperCase());
}

// Every public page starts here. identity: true also signs the guest in.
export async function page({ identity = false, footer = true, render } = {}) {
  // Browsers allow the camera only over HTTPS.
  if (location.protocol === 'http:' && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return location.replace('https:' + location.href.slice(5));
  if (window.top !== window.self) return document.body.replaceChildren(); // not inside other sites' frames
  const here = location.pathname, bell = $('.bell'), me = $('.me'), online = $('.online');
  bell.addEventListener('click', act(showNotifications)); if (!footer) $('.foot')?.remove();
  on('me', p => { me.replaceChildren(avatar(p)); bell.classList.add('ready'); });
  on('badges', b => {
    const n = b.notifications + b.support, dot = $('.badge', bell); dot.hidden = !n; dot.textContent = n;
    if (b.invite) supportInvite(b.invite);
    if (b.support_video && here !== (LANG_BASE + '/support/')) supportBanner('video', 'An official DualStrangers admin has invited you to a video support call.', [h('a.button.primary', { href: (LANG_BASE + '/support/') }, 'Open support')]);
  });
  on('support_invite', supportInvite);
  on('notification', n => { toast(n.title); refreshBadges(); });
  on('support', () => refreshBadges());
  on('account_deleted', () => location.reload());
  on('account', a => { if (a.status === 'ip') location.reload(); else if (a.status !== 'active') location.href = (LANG_BASE + '/profile/'); });

  const main = $('#main'); startAnalytics(); startMotion();
  // A colour changed in the admin console reaches open pages by itself, and fades in.
  // It comes with the heartbeat, so a full house does not mean thousands of extra questions.
  let carried = false; on('badges', b => { if (b.theme) { carried = true; applyTheme(b.theme); } });
  const recolour = async () => { if (carried) return refreshBadges(); if (document.visibilityState !== 'visible' || !state.boot) return; const { data } = await sb.from('platform_settings').select('value').eq('key', 'theme').maybeSingle(); if (data) applyTheme(data.value); else if (!state.me) { const b = await rpc('bootstrap').catch(() => null); if (b?.settings) applyTheme(b.settings.theme); } };
  setInterval(() => carried || recolour().catch(() => {}), 60000); document.addEventListener('visibilitychange', () => recolour().catch(() => {}));
  try {
    const b = await boot();
    if (b.blocked) throw new AppError(b.why === 'ip' ? 'IP_BLOCKED' : 'COUNTRY_BLOCKED');
    applyTheme(b.settings.theme);
    // A picture changed since the last publish is shown straight away.
    for (const [k, el, attr] of [['logo', $('.brand img'), 'src'], ['icon', $('link[rel=icon][type]'), 'href']]) if (b.brand?.[k] && el) { if (k === 'logo') document.querySelectorAll('.brand img, .foot img').forEach(i => { i.hidden = false; i.previousElementSibling.hidden = true; }); el[attr] = `${sb.storage.from('branding').getPublicUrl(k + '.png').data.publicUrl}?v=${b.brand[k]}`; }
    if (b.online > 0 && b.online >= (b.settings.online_min ?? 1)) { online.classList.add('ready'); online.replaceChildren(num(b.online), h('span', ' online')); online.title = `${num(b.online)} online`; if (b.online > 999) online.classList.add('many'); }
    if (b.settings.maintenance_mode) toast('We are doing maintenance. Matching is paused.');
    if (identity || await hasSession()) await enter(!!identity);
    // Moving to another page, unlike reloading, ends a chat.
    try { const k = JSON.parse(sessionStorage.getItem('ds-resume')); if (k && k.path !== here) { sessionStorage.removeItem('ds-resume'); if (state.me) rpc('leave_session', { p_session: k.session, p_reason: 'end' }).catch(() => {}); } } catch { /* storage is off */ }
    if (identity !== 'any' && identity && state.me.status !== 'active') return void fill(main, notice(state.me.status === 'banned' ? 'This account is banned' : 'This account is suspended',
      [state.me.status_reason, state.me.suspended_until && `It will be active again ${when(state.me.suspended_until)}.`].filter(Boolean).join(' '), h('a.button.primary', { href: (LANG_BASE + '/support/') }, 'Contact support')));
    if (state.me && b.settings.collect_battery && navigator.getBattery) navigator.getBattery().then(x => { const send = () => rpc('set_battery', { p_level: Math.round(x.level * 100) }).catch(() => {}); send(); x.addEventListener('levelchange', send); });
    await render?.(main);
  } catch (e) {
    const err = toError(e);
    if (err.code === 'IP_BLOCKED') fill(main, notice('Access is blocked', err.message));
    else if (err.code === 'COUNTRY_BLOCKED') fill(main, notice('Not available in your region', 'DualStrangers cannot be used from the country you are connecting from.'));
    else if (identity) fill(main, notice('We could not open this page', err.message, h('button.primary', { type: 'button', onclick: () => location.reload() }, 'Try again')));
    else render?.(main);
  }
}
export const notice = (title, text, ...actions) => h('section.notice', mark(), h('h1', title), h('p', text), h('div.row', actions));

export function supportBanner(id, text, actions) {
  if ($(`[data-banner=${id}]`)) return;
  const b = h('aside.official', { 'data-banner': id, role: 'alertdialog', 'aria-label': 'Official message' }, h('strong', icon('shield'), 'Official DualStrangers team'), h('p', text), h('div.row', actions));
  document.body.append(b); return b;
}
function supportInvite(r) {
  const answer = yes => act(async () => {
    const { conversation_id } = await rpc('support_respond', { p_request: r.id, p_accept: yes }); b?.remove();
    if (!yes) return toast('Invitation declined.');
    const url = `${LANG_BASE}/support/?c=${conversation_id}`;
    if (document.body.dataset.busy) window.open(url, '_blank', 'noopener'); else location.href = url;
  });
  const b = supportBanner('invite', `${r.kind === 'video' ? 'Our team invites you to a video call. You will see a staff member and they will see you, once you turn on your camera.' : 'Our team invites you to a text chat.'} “${r.message}”`, [h('button.primary', { type: 'button', onclick: answer(true) }, 'Accept'), h('button.ghost', { type: 'button', onclick: answer(false) }, 'Decline')]);
}
async function showNotifications() {
  const list = await rpc('read_notifications'); refreshBadges();
  dialog({ title: 'Notifications', body: list.length ? h('ul.plain', list.map(n => h('li', h('a', { href: n.link ?? '#' }, h('strong', n.title), n.body && h('p', n.body), h('small', when(n.created_at)))))) : h('p', 'Nothing yet. Account and support updates will show up here.') });
}

export function profileForm({ first = false, onsaved }) {
  const p = state.me, name = h('input#p-name', { value: first && /^Guest /.test(p.display_name) ? '' : p.display_name, maxlength: 24, required: true, autocomplete: 'nickname', placeholder: 'What should we call you?' });
  const gender = select([['', 'Choose'], ...state.boot.genders.map(g => [g.code, g.label])], p.gender ?? '', { id: 'p-gender', required: true });
  const age = h('input#p-age', { type: 'number', min: 1, max: 99, inputmode: 'numeric', required: true, value: p.age ?? '' });
  const bio = h('textarea#p-bio', { maxlength: 160, rows: 2, value: p.bio });
  const adult = h('input#p-adult', { type: 'checkbox', required: true });
  const photo = h('div.photo'), file = h('input#p-photo', { type: 'file', accept: 'image/*', hidden: true, onchange: act(async () => { if (file.files[0]) { await uploadAvatar(file.files[0]); draw(); toast('Photo updated.'); } }) });
  const draw = () => fill(photo, avatar(state.me, 'big'), h('div.row', h('label.button.ghost', { for: 'p-photo' }, state.me.avatar_path ? 'Change photo' : 'Add a photo'), state.me.avatar_path && h('button.ghost', { type: 'button', onclick: act(async () => { await removeAvatar(); draw(); }) }, 'Remove')), file);
  draw();
  return h('form.form', { onsubmit: act(async () => {
    const r = await rpc('update_profile', { p_name: name.value, p_gender: gender.value, p_age: age.valueAsNumber || null, p_bio: bio.value, p_adult: adult.checked });
    if (r.underage) { location.href = (LANG_BASE + '/profile/'); return; }
    setMe(r.profile); onsaved?.();
  }) }, !first && photo,
    field('Display name', name), h('div.two', field('Gender', gender, first && 'Used for matching.'), field('Age', age)),
    field('Short bio', bio, 'Optional. Shown to the people you meet.'),
    first && h('label.check', adult, h('span', 'I am 18 or older, and I agree to the ', h('a', { href: (LANG_BASE + '/terms/'), target: '_blank' }, 'terms'), ', ', h('a', { href: (LANG_BASE + '/privacy/'), target: '_blank' }, 'privacy notice'), ' and ', h('a', { href: (LANG_BASE + '/safety/'), target: '_blank' }, 'safety guidelines'), '.')),
    h('button.primary', { type: 'submit' }, first ? 'Continue' : 'Save profile'));
}
export const ensureProfile = () => state.me.onboarded ? Promise.resolve(true) : new Promise(res => {
  let ok = false; const d = dialog({ title: 'Before you meet someone', body: h('div', h('p', 'No email or password. Just tell people who they are talking to.'), profileForm({ first: true, onsaved: () => { ok = true; d.close(); } })) });
  d.addEventListener('close', () => res(ok));
});

export function seekPicker(value, onchange) {
  const s = state.boot.settings, options = [...(s.any_matching_enabled ? [['any', 'Anyone']] : []), ...state.boot.genders.filter(g => g.seek).map(g => [g.code, g.label])];
  if (!options.some(o => o[0] === value)) { value = options[0]?.[0]; onchange(value); }
  return h('fieldset.segments', h('legend', 'I want to meet'), h('div', { class: options.length === 4 ? 'four' : '' }, options.map(([v, l]) => h('label', h('input', { type: 'radio', name: 'seek', value: v, checked: v === value, onchange: () => onchange(v) }), h('span', l)))));
}

const REASONS = [['underage', 'They may be under 18'], ['nudity', 'Nudity or sexual content'], ['harassment', 'Harassment or bullying'], ['hate', 'Hate or discrimination'], ['violence', 'Violence or threats'], ['scam', 'Scam or spam'], ['impersonation', 'Pretending to be someone'], ['wrong_gender', 'Not the gender they chose'], ['other', 'Something else']];
export function reportDialog(conversation, name, history, done, help) {
  const cat = select(REASONS, 'harassment', { id: 'r-cat' }), details = h('textarea#r-details', { rows: 3, maxlength: 1000 }), attach = h('input#r-attach', { type: 'checkbox' }), block = h('input#r-block', { type: 'checkbox', checked: true });
  const urgent = help && h('div.urgent', h('p', h('strong', 'Do you need help right now? '), 'Our staff can speak to you both if someone is on duty. In danger, call your local emergency number.'), h('button.small', { type: 'button', onclick: act(async ev => { const b = ev.currentTarget; await help(); b.textContent = 'Staff have been alerted'; toast('Our staff have been alerted.'); }) }, 'Call our staff'));
  dialog({ title: `Report ${name}`, body: h('div.form', urgent, field('What happened?', cat), field('Details', details, 'Optional'),
    history.length > 0 && h('label.check', attach, h('span', 'Attach this chat so moderators can read it. It is only on your device, so without this they cannot see it.')), h('label.check', block, h('span', `Block ${name} so we never match again`))),
    actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Send report', cls: 'danger', run: async () => { await rpc('report_peer', { p_conversation: conversation, p_category: cat.value, p_details: details.value, p_messages: attach.checked ? history.slice(-100) : null, p_block: block.checked }); toast('Report sent. Thank you for telling us.'); done?.(block.checked); } }] });
}
