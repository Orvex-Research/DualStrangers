import { h, fill, $, act, field, toError, AppError } from '../lib.js';
import { sb, rpc } from './core.js';
import { captchaOptions } from '../captcha.js';
const q = new URLSearchParams(location.search), next = q.get('next');
const go = () => { location.href = next?.startsWith('/admin/') ? next : '/admin/'; };
const email = h('input#email', { type: 'email', required: true, autocomplete: 'username' }), pass = h('input#password', { type: 'password', required: true, autocomplete: 'current-password' });
fill($('#main'), h('form.panel.form', { onsubmit: act(async () => {
  const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value, options: await captchaOptions() }); if (error) { pass.value = ''; throw toError(error); }
  if (!await rpc('admin_me')) { await sb.auth.signOut({ scope: 'local' }); throw new AppError('X', 'This account has no staff role.'); }
  go();
}) }, h('h1', 'DualStrangers Admin'), q.has('denied') && h('p.callout', 'Your account no longer has a staff role.'), field('Email', email), field('Password', pass), h('button.primary', { type: 'submit' }, 'Sign in'), h('small', 'Staff only. You are signed out when you close this tab.')));
if ((await sb.auth.getSession()).data.session && await rpc('admin_me').catch(() => null)) go();
