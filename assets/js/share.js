// Opens the phone's share sheet, or copies the link on computers.
import { toast } from './lib.js';
export async function share(text = 'Random video chat with someone new', copied = 'Link copied', url = location.origin + '/') {
  try { if (navigator.share) return await navigator.share({ title: 'DualStrangers', text, url }); await navigator.clipboard.writeText(url); toast(copied); }
  catch (e) { if (e.name !== 'AbortError') toast(url); }
}
