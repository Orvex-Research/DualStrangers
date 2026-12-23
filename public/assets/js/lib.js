// Small DOM and formatting helpers shared by the public site and the admin console.

// h('button.primary#go', { onclick, disabled }, 'Text', child…)
// Strings always become text nodes, so user content can never turn into markup.
export function h(spec, attrs, ...kids) {
  if (attrs == null || typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs)) { kids.unshift(attrs); attrs = {}; }
  const [, tag, rest] = spec.match(/^([\w-]*)(.*)$/);
  const el = document.createElement(tag || 'div');
  for (const [, kind, name] of rest.matchAll(/([.#])([\w-]+)/g)) kind === '#' ? el.id = name : el.classList.add(name);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.classList.add(...String(v).split(' ').filter(Boolean));
    else if (['value', 'checked', 'disabled', 'muted', 'hidden', 'autoplay', 'playsInline', 'srcObject', 'selected', 'open', 'required'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
export function add(el, kids) {
  for (const k of [kids].flat(Infinity)) if (k != null && k !== false && k !== '') el.append(k instanceof Node ? k : String(k));
  return el;
}
export const fill = (el, ...kids) => { el.replaceChildren(); return add(el, kids); };
export const $ = (q, el = document) => el.querySelector(q);

const ICONS = {
  video: 'M3 7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM15 10l6-3v10l-6-3',
  text: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.6-6 8-6s8 2 8 6',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4', mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  micoff: 'M9 9v2a3 3 0 0 0 5 2M15 10V6a3 3 0 0 0-6-.5M5 11a7 7 0 0 0 11 5.7M19 11a7 7 0 0 1-.6 2.8M12 18v3M4 4l16 16',
  camoff: 'M9 5h4a2 2 0 0 1 2 2v3l6-3v10M15 17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7M4 4l16 16', next: 'M5 5l8 7-8 7zM18 5v14', stop: 'M6 6h12v12H6z',
  flag: 'M5 21V4h12l-2 4 2 4H5', block: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM6 6l12 12', heart: 'M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-3 4.5 4.5 0 0 1 8 3c0 6-8 11-8 11z',
  send: 'M4 12l16-8-6 16-3-7z', shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.500-1-8-4-8-9V6zM9 12l2 2 4-4', close: 'M6 6l12 12M18 6L6 18', back: 'M15 5l-7 7 7 7',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', grid: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z', live: 'M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 8a6 6 0 0 0 0 8M16 8a6 6 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  log: 'M6 3h9l4 4v14H6zM9 11h7M9 15h7', key: 'M8 15a4 4 0 1 1 3.500-6H21v4h-3v3h-4v-3h-2.500A4 4 0 0 1 8 15z', out: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9', match: 'M9 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM15 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
};
export function icon(name) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icon'); s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', ICONS[name]); s.append(p); return s;
}

const ERRORS = {
  NOT_AUTHENTICATED: 'Your session ended. Reload the page to continue.', NO_PROFILE: 'Your session ended. Reload the page to continue.',
  COUNTRY_BLOCKED: 'DualStrangers is not available in your region.', ACCOUNT_BANNED: 'This account is banned. You can appeal from the Support page.',
  ACCOUNT_SUSPENDED: 'This account is suspended. You can contact us from the Support page.', MAINTENANCE: 'We are doing maintenance. Please try again soon.',
  PROFILE_INCOMPLETE: 'Finish your profile first.', RATE_LIMITED: 'That was a bit fast. Wait a moment and try again.', INVALID_AGE: 'Enter your age as a number.',
  INVALID_NAME: 'Use a name between 2 and 24 characters.', RESERVED_NAME: 'That name could be mistaken for our team. Pick another.', INVALID_BIO: 'Keep your bio under 160 characters.',
  NO_LINKS: 'Links are not allowed in names or bios.', INVALID_GENDER: 'Choose a gender from the list.', ADULT_REQUIRED: 'Confirm that you are 18 or older to continue.',
  IN_SESSION: 'End your current chat or search first.', GENDER_COOLDOWN: 'You changed your gender recently. Try again later.', INVALID_AVATAR: 'That photo could not be used. Try another.',
  STAFF_ACCOUNT: 'You are signed in with a staff account here. Use the admin console.', MODE_DISABLED: 'This chat type is switched off right now.',
  GENDER_PAUSED: 'Matching is paused for your profile right now. Please try again later.', SEEK_DISABLED: 'That preference is not available right now. Choose another.',
  NOT_FOUND: 'That is no longer available.', INVALID_MESSAGE: 'Write between 1 and 1000 characters.', CHAT_CLOSED: 'This chat is closed.',
  SUPPORT_CLOSED: 'Support requests are switched off right now.', SUPPORT_OPEN: 'There is already an open support request.', FORBIDDEN: 'Your role does not allow this.',
  REASON_REQUIRED: 'Write a short reason. It is kept in the activity log.', JOIN_FIRST: 'Join this conversation before replying.', INVITE_DECLINED: 'This person declined an invitation in the last 24 hours.',
  INVALID_SETTING: 'That value is not valid for this setting.', LAST_GENDER: 'Keep at least one gender option enabled.', GENDER_IN_USE: 'People are using this option. Disable it instead.',
  STAFF_NOT_FOUND: 'No confirmed account uses that email. Add the user in Supabase first.', STAFF_UNCONFIRMED: 'That email address is not confirmed yet.', LAST_OWNER: 'There must always be at least one Owner.',
  INVALID_REQUEST: 'That is not possible right now.', anonymous_provider_disabled: 'Guest access is not switched on yet. The site owner needs to enable anonymous sign-ins in Supabase.',
  over_request_rate_limit: 'Too many new guests from your network. Try again in a little while.', invalid_credentials: 'The email or password is not right.',
};
export class AppError extends Error { constructor(code, text) { super(text ?? ERRORS[code] ?? 'Something went wrong. Please try again.'); this.code = code; } }
export function toError(e) {
  if (e instanceof AppError) return e;
  const code = ERRORS[e?.message] ? e.message : ERRORS[e?.code] ? e.code : null;
  if (code) return new AppError(code);
  if (e?.code === '23514') return new AppError('INVALID_REQUEST', 'One of those values is not allowed.');
  if (e?.code === 'PGRST202') return new AppError('NOT_INSTALLED', 'The database is not set up yet. Run the SQL files from the setup guide.');
  if (/fetch|network|load failed/i.test(e?.message ?? '')) return new AppError('NETWORK', 'No connection. Check your internet and try again.');
  console.error(e);
  return new AppError('UNKNOWN');
}

let toasts;
export function toast(text, kind = '') {
  toasts ??= document.body.appendChild(h('div.toasts', { role: 'status', 'aria-live': 'polite' }));
  const t = h('div.toast', { class: kind }, text);
  toasts.append(t); setTimeout(() => t.remove(), 5000);
}
// Wraps a click handler: disables the button while it runs and shows any error.
export const act = fn => async ev => {
  ev?.preventDefault?.();
  const b = ev?.submitter ?? ev?.currentTarget; if (b?.tagName === 'BUTTON') b.disabled = true;
  try { return await fn(ev); } catch (e) { toast(toError(e).message, 'bad'); } finally { if (b?.tagName === 'BUTTON') b.disabled = false; }
};

export function dialog({ title, body, actions = [], dismissible = true, cls = '' }) {
  const d = h('dialog', { class: cls, 'aria-labelledby': 'dlg-title' },
    h('header', h('h2#dlg-title', title), dismissible && h('button.ghost.square', { type: 'button', 'aria-label': 'Close', onclick: () => d.close() }, icon('close'))),
    h('div.dialog-body', body), actions.length > 0 && h('footer', actions.map(a => h('button', { type: 'button', class: a.cls ?? '', onclick: act(async () => { if (await a.run?.() !== false) d.close(); }) }, a.label))));
  if (!dismissible) d.addEventListener('cancel', e => e.preventDefault());
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal(); return d;
}
export const confirmBox = (title, text, label, run, cls = 'danger') => dialog({ title, body: h('p', text), actions: [{ label: 'Cancel', cls: 'ghost' }, { label, cls, run }] });
export const field = (label, input, hint) => h('label.field', h('span', label), input, hint && h('small', hint));
export const select = (options, value, attrs = {}) => { const s = h('select', attrs, options.map(([v, l]) => h('option', { value: v }, l))); s.value = value; return s; };

const DAY = 864e5;
export const time = iso => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export const when = iso => { if (!iso) return 'Never'; const d = new Date(iso); return Date.now() - d < DAY && d.getDate() === new Date().getDate() ? time(iso) : d.toLocaleDateString([], { day: 'numeric', month: 'short', year: Date.now() - d > 300 * DAY ? 'numeric' : undefined }) + ', ' + time(iso); };
export const duration = iso => { const s = Math.max(0, Math.floor((Date.now() - new Date(iso)) / 1000)), p = n => String(n).padStart(2, '0'); return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + p(Math.floor(s / 60) % 60) + ':' + p(s % 60); };
export const num = n => Number(n ?? 0).toLocaleString();
