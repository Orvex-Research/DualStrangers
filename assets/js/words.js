// Finds a listed word in a message. Whole words only; sees through l33t spelling and stretched letters.
const SWAP = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
const plain = t => t.toLowerCase().normalize('NFKC'), swap = t => t.replace(/[013457@$!]/g, c => SWAP[c]), squeeze = t => t.replace(/(.)\1+/gu, '$1');
const split = t => t.split(/[^\p{L}\p{M}\p{N}@$!]+/u).map(w => w.replace(/^!+|!+$/g, '')).filter(Boolean);
export function findBadWord(text, list) {
  const words = split(plain(text)), forms = words.map(w => new Set([w, swap(w), squeeze(w), squeeze(swap(w))]));
  for (const raw of (list ?? '').split(',')) {
    const bad = plain(raw.trim()); if (!bad) continue;
    const parts = split(bad), b = parts.map(p => [p, squeeze(p)]);
    for (let i = 0; i + b.length <= forms.length; i++) if (b.every(([p, q], k) => forms[i + k].has(p) || (forms[i + k].has(q) && words[i + k].length > p.length))) return raw.trim();
  }
  return null;
}
