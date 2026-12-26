// Movement on the public pages. Everything is readable without it, and it is off for
// people who ask their device for less motion.
import { icon } from './lib.js';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

function reveal() {
  if (calm || !('IntersectionObserver' in window)) return;
  const items = document.querySelectorAll('.facts li, .pair > *, .band > h2, .band > .lead, .night h2, .night .steps li, .versus, .faq details, .final .wrap > *, .doc > *, .about > *, .talks');
  // Things slide in from below, and slip back when scrolled past the lower edge again.
  let n = 0, t; const io = new IntersectionObserver(list => { for (const e of list) { const el = e.target, below = e.boundingClientRect.top > innerHeight * .6; if (e.isIntersecting) { el.style.transitionDelay = Math.min(n++ * 70, 280) + 'ms'; el.classList.add('in'); clearTimeout(t); t = setTimeout(() => { n = 0; }, 120); } else if (below) { el.style.transitionDelay = ''; el.classList.remove('in'); } } }, { rootMargin: '0px 0px -6% 0px' });
  for (const el of items) if (el.getBoundingClientRect().top > innerHeight * .92) { el.classList.add('rv'); io.observe(el); }
}
function tilt() {
  const app = document.querySelector('.hero .app'), hero = app?.closest('.hero'); if (!app || calm || !fine) return; let raf;
  hero.addEventListener('pointermove', e => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { const b = hero.getBoundingClientRect(), x = (e.clientX - b.left) / b.width - .5, y = (e.clientY - b.top) / b.height - .5; app.style.transform = `perspective(1400px) rotateY(${x * 7}deg) rotateX(${-y * 6}deg) translate3d(${x * 12}px, ${y * 10}px, 0)`; }); });
  hero.addEventListener('pointerleave', () => { cancelAnimationFrame(raf); app.style.transform = ''; });
  for (const card of document.querySelectorAll('.field-art')) card.addEventListener('pointermove', e => { const b = card.getBoundingClientRect(); card.style.setProperty('--mx', (e.clientX - b.left) + 'px'); card.style.setProperty('--my', (e.clientY - b.top) + 'px'); });
}
// Cards that glide by themselves, and can be dragged, swiped or stepped with the arrows.
function carousel(box) {
  const track = box.querySelector('ul'), cards = [...track.children], [prev, next] = box.querySelectorAll('.arrow'), dots = box.querySelector('.dots'); let at = 0, timer, hold = false;
  prev.append(icon('back')); next.append(icon('back'));
  const go = (n, jump) => { at = (n + cards.length) % cards.length; track.scrollTo({ left: cards[at].offsetLeft - track.offsetLeft - (track.clientWidth - cards[at].offsetWidth) / 2, behavior: calm || jump ? 'auto' : 'smooth' }); };
  const mark = () => { const mid = track.scrollLeft + track.clientWidth / 2; at = cards.reduce((b, c, i) => Math.abs(c.offsetLeft - track.offsetLeft + c.offsetWidth / 2 - mid) < Math.abs(cards[b].offsetLeft - track.offsetLeft + cards[b].offsetWidth / 2 - mid) ? i : b, 0); cards.forEach((c, i) => c.classList.toggle('on', i === at)); [...dots.children].forEach((d, i) => d.classList.toggle('on', i === at)); };
  cards.forEach(() => dots.append(document.createElement('i')));
  prev.addEventListener('click', () => { hold = true; go(at - 1); }); next.addEventListener('click', () => { hold = true; go(at + 1); });
  let raf; track.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(mark); }, { passive: true });
  const stop = () => clearInterval(timer), play = () => { stop(); if (!calm && !hold) timer = setInterval(() => document.visibilityState === 'visible' && go(at + 1), 3600); };
  for (const e of ['pointerenter', 'focusin', 'touchstart']) box.addEventListener(e, stop, { passive: true }); for (const e of ['pointerleave', 'focusout']) box.addEventListener(e, play);
  if (fine) { let from = null; track.addEventListener('pointerdown', e => { from = { x: e.clientX, left: track.scrollLeft }; track.classList.add('drag'); }); addEventListener('pointermove', e => { if (from) track.scrollLeft = from.left - (e.clientX - from.x); }); addEventListener('pointerup', () => { if (from) { from = null; track.classList.remove('drag'); go(at); } }); }
  new IntersectionObserver(([e]) => e.isIntersecting ? play() : stop()).observe(box); go(2, true); mark();
}
export function startMotion() { reveal(); tilt(); document.querySelectorAll('.talks').forEach(carousel); }
