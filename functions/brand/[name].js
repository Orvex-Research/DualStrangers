// GET /brand/icon, /brand/logo, /brand/share. Serves the picture uploaded under
// Admin → Branding, or the built-in one. Fixed addresses keep browsers, Google and
// link previews working when the picture changes.
const NAMES = ['icon', 'logo', 'share'];
export async function onRequestGet({ env, params, request }) {
  const name = params.name;
  if (!NAMES.includes(name)) return new Response('Not found', { status: 404 });
  const headers = { 'content-type': 'image/png', 'cache-control': 'public, max-age=300', 'x-content-type-options': 'nosniff' };
  if (env.SUPABASE_URL) {
    // The changing number makes a new picture visible within a minute.
    const from = `${env.SUPABASE_URL.trim().replace(/\/+$/, '')}/storage/v1/object/public/branding/${name}.png?t=${Math.floor(Date.now() / 6e4)}${new URL(request.url).searchParams.get('v') ?? ''}`;
    try { const r = await fetch(from); if (r.ok) return new Response(r.body, { headers }); } catch { /* use the built-in picture */ }
  }
  const own = await env.ASSETS.fetch(new URL(`/assets/img/${name}.png`, request.url));
  return new Response(own.body, { status: own.status, headers });
}
