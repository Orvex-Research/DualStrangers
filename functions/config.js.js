// GET /config.js. Builds the browser configuration from Cloudflare Pages environment
// variables, so the repository holds no project details.
// The browser has to receive these two values to talk to Supabase: they are public
// by design. A secret key is refused here because it would be published.
export function onRequestGet({ env }) {
  const url = (env.SUPABASE_URL ?? '').trim().replace(/\/+$/, ''), key = (env.SUPABASE_PUBLISHABLE_KEY ?? '').trim();
  let problem = '';
  if (!url || !key) problem = 'SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are not set in Cloudflare Pages.';
  else if (isSecret(key)) problem = 'SUPABASE_PUBLISHABLE_KEY holds a SECRET key. Replace it with the publishable key and revoke the secret one.';
  const config = problem ? { url: 'https://not-configured.invalid', key: 'none', problem } : { url, key, turnstileSiteKey: (env.TURNSTILE_SITE_KEY ?? '').trim() };
  return new Response(`export default ${JSON.stringify(config)};\n`, {
    headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': problem ? 'no-store' : 'public, max-age=300', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex' },
  });
}
function isSecret(key) {
  if (key.startsWith('sb_secret_')) return true;
  try { return JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role'; } catch { return false; }
}
