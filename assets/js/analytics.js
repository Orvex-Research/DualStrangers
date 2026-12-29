// Google Analytics: page views and a few anonymous counts. It never receives names, IDs,
// messages or anything about whom someone meets. In Europe it waits for the visitor's yes.
import { h, LANG_BASE } from './lib.js';
const ID = 'G-2213J1TRBK', KEY = 'ds-analytics', live = /(^|\.)dualstrangers\.cv$/.test(location.hostname);
const EUROPE = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB', 'CH'];
const OFF = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' }, read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
window.dataLayer = window.dataLayer || [];
function gtag() { window.dataLayer.push(arguments); } // Google requires the arguments object itself
export const track = name => { if (live && read() !== 'no') gtag('event', name); };

export function startAnalytics() {
  if (!live || window.dsAnalytics || navigator.webdriver) return; window.dsAnalytics = true;
  const choice = read(); if (choice === 'no') return;
  let europe = true; try { europe = /^(Europe|Atlantic\/(Canary|Madeira|Azores|Reykjavik|Faroe))/.test(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch { /* ask, to be safe */ }
  gtag('consent', 'default', { ...OFF, analytics_storage: choice === 'yes' ? 'granted' : 'denied', region: EUROPE });
  gtag('consent', 'default', { ...OFF, analytics_storage: europe && choice !== 'yes' ? 'denied' : 'granted' });
  gtag('js', new Date());
  // The address without its query, which can hold the number of a support chat.
  gtag('config', ID, { page_location: location.origin + location.pathname, allow_google_signals: false, allow_ad_personalization_signals: false });
  const load = () => document.head.append(h('script', { async: true, src: 'https://www.googletagmanager.com/gtag/js?id=' + ID }));
  if (europe && !choice) return ask(load);
  'requestIdleCallback' in window ? requestIdleCallback(load, { timeout: 3000 }) : setTimeout(load, 1200);
}
function ask(load) {
  const pick = v => () => { try { localStorage.setItem(KEY, v); } catch { /* private mode */ } box.remove(); if (v === 'yes') { gtag('consent', 'update', { analytics_storage: 'granted' }); load(); } };
  const box = h('aside.cookies', { role: 'dialog', 'aria-label': 'Analytics cookies' }, h('p', 'May we use Google Analytics cookies to count visits? We never send names, chats or whom you meet. ', h('a', { href: (LANG_BASE + '/privacy/') }, 'Privacy notice')), h('div.row', h('button.small.primary', { type: 'button', onclick: pick('yes') }, 'Allow'), h('button.small', { type: 'button', onclick: pick('no') }, 'No thanks')));
  document.body.append(box);
}
