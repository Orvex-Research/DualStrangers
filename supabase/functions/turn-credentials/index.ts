// Optional. Exchanges Cloudflare Realtime TURN secrets for credentials that expire
// after two hours, and only for someone who is in a call right now.
// Secrets: TURN_KEY_ID, TURN_KEY_API_TOKEN. Setup: docs/SETUP.md, step 9.

const origins = (Deno.env.get('ALLOWED_ORIGINS') ?? 'https://dualstrangers.cv,https://www.dualstrangers.cv').split(',');

Deno.serve(async req => {
  const origin = req.headers.get('origin') ?? '';
  const headers = {
    'access-control-allow-origin': origins.includes(origin) ? origin : origins[0], vary: 'origin',
    'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type', 'content-type': 'application/json', 'cache-control': 'no-store',
  };
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return reply(405, { error: 'METHOD' });

  const authorization = req.headers.get('authorization') ?? '', apikey = req.headers.get('apikey') ?? '';
  if (!authorization || !apikey) return reply(401, { error: 'NOT_AUTHENTICATED' });
  // Asked as the caller, so the database decides who they are.
  const check = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/may_use_turn`, { method: 'POST', headers: { authorization, apikey, 'content-type': 'application/json' }, body: '{}' });
  if (!check.ok) return reply(401, { error: 'NOT_AUTHENTICATED' });
  const allowed = await check.json() === true;
  if (!allowed) return reply(403, { error: 'NOT_IN_A_CALL' });

  const id = Deno.env.get('TURN_KEY_ID'), token = Deno.env.get('TURN_KEY_API_TOKEN');
  if (!id || !token) return reply(503, { error: 'TURN_NOT_CONFIGURED' });
  const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ ttl: 7200 }),
  });
  if (!r.ok) { console.error('Cloudflare TURN', r.status); return reply(502, { error: 'TURN_UNAVAILABLE' }); }
  const { iceServers } = await r.json();
  return reply(200, { iceServers: Array.isArray(iceServers) ? iceServers : [iceServers] });
});
