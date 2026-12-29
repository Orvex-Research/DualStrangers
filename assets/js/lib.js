// Small DOM and formatting helpers shared by the public site and the admin console.

// h('button.primary#go', { onclick, disabled }, 'Text', child…)
// Strings always become text nodes, so user content can never turn into markup.
// Pages in Bangla live under /bn/, and their links stay there.
export const LANG_BASE = document.documentElement.lang === 'bn' ? '/bn' : '';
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

// Solid symbols: [filled shape, optional line on top].
const SOLID = {
  video: ['M4.8 6h7.900A2.800 2.800 0 0 1 15.500 8.800v6.400a2.800 2.800 0 0 1-2.800 2.800H4.800A2.800 2.800 0 0 1 2 15.200V8.800A2.800 2.800 0 0 1 4.800 6zM17 10.400l3.600-2.400c.6-.4 1.400 0 1.400.8v6.400c0 .8-.8 1.200-1.400.8L17 13.600z'],
  mic: ['M12 2.500A3.500 3.500 0 0 0 8.500 6v5a3.500 3.500 0 0 0 7 0V6A3.500 3.500 0 0 0 12 2.500z', 'M5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M9 21h6'],
  end: ['M12 8.800c-4 0-7.500 1-9.400 2.800-.7.6-.9 1.500-.7 2.400l.4 1.600c.2.9 1.100 1.400 2 1.200l2.700-.6c.8-.2 1.300-.9 1.300-1.700v-1.600c1.100-.4 2.400-.6 3.700-.6s2.600.2 3.700.6v1.600c0 .8.5 1.500 1.300 1.700l2.700.6c.9.2 1.800-.3 2-1.200l.4-1.600c.2-.9 0-1.800-.7-2.400C19.500 9.800 16 8.800 12 8.800z'],
  next: ['M4 6.700c0-1.100 1.200-1.700 2.100-1.100l7.400 5.300c.8.500.8 1.700 0 2.200l-7.400 5.300c-.9.6-2.100 0-2.100-1.100zM17 5.800a1.300 1.300 0 0 1 2.600 0v12.400a1.300 1.300 0 0 1-2.600 0z'],
  mic2: ['M12 2.5A3.5 3.5 0 0 0 8.5 6v5a3.5 3.5 0 0 0 7 0V6A3.5 3.5 0 0 0 12 2.5z', 'M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21'],
  text: ['M12 3.500c-5.500 0-9.800 3.500-9.800 8 0 2.400 1.200 4.600 3.200 6-.1 1-.6 2-1.400 2.800-.3.3-.1.7.3.700 1.900-.1 3.500-.8 4.700-1.700 1 .2 2 .3 3 .3 5.500 0 9.800-3.600 9.800-8.100s-4.300-8-9.800-8z'],
  user: ['M12 12a4.300 4.300 0 1 0 0-8.600A4.300 4.300 0 0 0 12 12zM3.800 19.200c0-3.300 3.700-5.400 8.200-5.400s8.200 2.100 8.200 5.400c0 .9-.7 1.600-1.600 1.600H5.400c-.9 0-1.600-.7-1.600-1.600z'],
  shield: ['M12 2.500l7.300 2.700c.4.200.7.600.7 1v5.300c0 5-3.300 8.300-7.600 9.900-.3.100-.5.100-.8 0C7.300 19.800 4 16.500 4 11.500V6.200c0-.4.3-.8.700-1z'],
  flag: ['M6 4.600c2.800-1.300 4.800 1 7.600.2 2-.6 3.700-.6 5.100-.2.400.1.700.500.700.900v7.700c0 .6-.6 1-1.200.9-1.300-.2-2.800-.1-4.600.4-2.800.8-4.800-1.500-7.600-.2z', 'M5 3.500V21'],
};
SOLID.micoff = [SOLID.mic[0], SOLID.mic[1] + 'M4 3l16 18']; SOLID.camoff = [SOLID.video[0], 'M3 3l18 18'];
const ICONS = {
  flip: 'M4 9a8 8 0 0 1 14-3l2 2M20 3v5h-5M20 15a8 8 0 0 1-14 3l-2-2M4 21v-5h5', save: 'M12 4v11M7 11l5 5 5-5M5 20h14', sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4 4l2 2M18 18l2 2M2 12h2M20 12h2M4 20l2-2M18 6l2-2', moon: 'M20 14a8 8 0 0 1-10-10 8 8 0 1 0 10 10z', link: 'M9 15l6-6M10 6l2-2a4 4 0 0 1 6 6l-2 2M14 18l-2 2a4 4 0 0 1-6-6l2-2', palette: 'M12 3a9 9 0 0 0 0 18c2 0 2-2 1-3s0-3 2-3h3c2 0 3-1 3-3a9 9 0 0 0-9-9zM7.5 11h.01M11 7.5h.01M15.5 8.500h.01', ban: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM6 6l12 12',
  up: 'M12 19V6M6 11.500L12 5.500l6 6', photo: 'M4 5h16v14H4zM4 16l5-5 4 4 2.500-2.500L20 17M15.500 9.500h.01',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4',
  block: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM6 6l12 12',
  close: 'M6 6l12 12M18 6L6 18', back: 'M15 5l-7 7 7 7',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', grid: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z', live: 'M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 8a6 6 0 0 0 0 8M16 8a6 6 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  ads: 'M4 10v4h3l9 4.500V5.500L7 10zM8 14.500V19h3v-3.500M19 9.500a4 4 0 0 1 0 5', log: 'M6 3h9l4 4v14H6zM9 11h7M9 15h7', key: 'M8 15a4 4 0 1 1 3.500-6H21v4h-3v3h-4v-3h-2.500A4 4 0 0 1 8 15z', out: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9', match: 'M9 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM15 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
};
export function icon(name) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), [solid, line] = SOLID[name] ?? [null, ICONS[name]];
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icon'); s.setAttribute('aria-hidden', 'true');
  for (const [d, cls] of [[solid, 'solid'], [line, 'line']]) if (d) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('class', cls); s.append(p); }
  return s;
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
  IP_BLOCKED: 'Access from your network is blocked. If this is a mistake, try another network or contact us.', GENDER_LOCKED: 'Our team set your gender after a report. Contact support to change it.', INVALID_IP: 'Enter an IP address such as 203.0.113.9, or a range such as 203.0.113.0/24.', IP_TOO_WIDE: 'That range is too wide. Use /16 or narrower.', IP_IS_YOURS: 'That range includes your own connection.', NOT_WAITING: 'Both people must be waiting for a match right now.', NOT_COMPATIBLE: 'These two cannot be connected: they want different chat types or people, or one has blocked the other.', JOIN_DECLINED: 'They declined a moment ago. You can ask again after 10 minutes.', JOIN_BUSY: 'Another staff member has already asked to join.', NOBODY_FREE: 'Nobody who fits is free right now.',
  INVALID_REQUEST: 'That is not possible right now.', anonymous_provider_disabled: 'Guest access is not switched on yet. The site owner needs to enable anonymous sign-ins in Supabase.',
  over_request_rate_limit: 'Too many new guests from your network. Try again in a little while.', invalid_credentials: 'The email or password is not right.',
};
export class AppError extends Error { constructor(code, text) { super(text ?? ERRORS[code] ?? 'Something went wrong. Please try again.'); this.code = code; } }
export function toError(e) {
  if (e instanceof AppError) return e;
  const code = ERRORS[e?.message] ? e.message : ERRORS[e?.code] ? e.code : null;
  if (code) return new AppError(code);
  if (e?.code === '23514') return new AppError('INVALID_REQUEST', 'One of those values is not allowed.');
  if (e?.code === 'PGRST202') return new AppError('NOT_INSTALLED', 'The database needs an update. Run the newest update file from the supabase folder in the Supabase SQL Editor.');
  if (/fetch|network|load failed/i.test(e?.message ?? '')) return new AppError('NETWORK', 'No connection. Check your internet and try again.');
  console.error(e);
  return new AppError('UNKNOWN');
}

let toasts;
export function toast(text, kind = '') {
  toasts ??= document.body.appendChild(h('div.toasts', { role: 'status', 'aria-live': 'polite' }));
  const t = h('div.toast', { class: kind }, text);
  toasts.append(t); setTimeout(() => { t.classList.add('leaving'); setTimeout(() => t.remove(), 280); }, 5000);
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
  // Every way of closing plays the leaving animation first.
  const shut = d.close.bind(d); d.close = () => { if (!d.open || d.classList.contains('leaving')) return; d.classList.add('leaving'); setTimeout(shut, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 190); };
  if (dismissible) d.addEventListener('cancel', e => { e.preventDefault(); d.close(); });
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
