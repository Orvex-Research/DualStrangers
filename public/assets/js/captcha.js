// Cloudflare Turnstile, used by guest and staff sign-in when a site key is configured.
import config from './config.js';
import { AppError, h, dialog } from './lib.js';

export const captchaOptions = async () => config.turnstileSiteKey ? { captchaToken: await captcha() } : {};
async function captcha() {
  if (!window.turnstile) await new Promise((ok, no) => document.head.append(h('script', { src: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit', onload: ok, onerror: () => no(new AppError('NETWORK', 'The security check could not load. Check your connection.')) })));
  return new Promise((ok, no) => {
    const box = h('div'); const d = dialog({ title: 'Quick security check', body: box, dismissible: false });
    turnstile.render(box, { sitekey: config.turnstileSiteKey, theme: 'dark', callback: t => { d.close(); ok(t); }, 'error-callback': () => { d.close(); no(new AppError('CAPTCHA', 'The security check failed. Reload and try again.')); } });
  });
}
