// One Google ad on the home page, and only there. Chat, profile and support pages never load this.
// In Europe, Google requires its own consent message first, so no ad is requested there for now.
import { boot } from './api.js';
const box = document.querySelector('.ad');
let europe = true; try { europe = /^(Europe|Atlantic\/(Canary|Madeira|Azores|Reykjavik|Faroe))/.test(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch { /* unknown: no ad */ }
// Staff switch it on and give the ad unit's number in the admin console, under Ads.
const set = box && !europe ? (await boot().catch(() => null))?.settings : null, slot = String(set?.adsense_slot ?? '').trim();
if (set?.adsense_home && /^\d{8,12}$/.test(slot)) {
  const load = () => {
    const ins = document.createElement('ins'); ins.className = 'adsbygoogle'; Object.assign(ins.dataset, { adClient: box.dataset.client, adSlot: slot, adFormat: 'auto', fullWidthResponsive: 'true' });
    box.hidden = false; box.append(ins);
    const s = document.createElement('script'); s.async = true; s.crossOrigin = 'anonymous'; s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(box.dataset.client);
    s.onerror = () => { box.hidden = true; }; // an ad blocker: leave no empty frame
    document.head.append(s); (window.adsbygoogle = window.adsbygoogle || []).push({});
  };
  // Not before the visitor comes near it, so the page itself stays fast.
  box.hidden = false; const io = new IntersectionObserver(l => { if (l.some(e => e.isIntersecting)) { io.disconnect(); load(); } }, { rootMargin: '600px' }); io.observe(box);
}
