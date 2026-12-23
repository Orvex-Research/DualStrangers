# Tests

## Results, 23 December 2026

Run against a complete local Supabase stack (Postgres 17, Auth, Realtime, Storage, API gateway, Edge Runtime) and Chromium with simulated cameras.

| Suite | Result | Covers |
|---|---|---|
| `backend.test.mjs` | 24 of 24 passed | Guest sign-in and validation, refused direct writes, every staff function refused to guests, preferences, 24 simultaneous searches, skip cooldown, blocks, switches, balance, chat privacy, rate limit, reports, bans, role limits, country blocking, support consent, private channels, photo storage, account deletion, retention |
| `browser.test.mjs` | 8 of 8 passed | All public pages, 404, a real two-way WebRTC call (desktop and phone size), chat, read receipts, camera off, Next, Stop, saved chats, reports, photo upload, under-18 refusal, account deletion, every admin page, support text and video, ban, country notice, CAPTCHA token sent (simulated Turnstile), no console or CSP errors |
| Edge Function, by hand | Passed | Refuses no token, a bad token, and someone not in a call. Passes a caller who is in a call. |
| Cloudflare `wrangler pages dev` | Passed | Admin routes, 404, redirects, security headers |

## Not tested

- The hosted Supabase project and the live domain. The SQL has to be run there first.
- Whether hosted Supabase passes on `cf-ipcountry`. Tests set the header themselves. See SETUP step 7.
- Calls between two real networks, real cameras, Safari and Firefox.
- Real TURN credentials from Cloudflare, and real Turnstile.
- Load.

## Run them

Needs Docker, Node 22, `psql` and the Supabase CLI. Tests refuse to run against a hosted project, because they delete all data first. In a scratch folder, run `supabase init`, enable anonymous sign-ins and raise the `anonymous_users` and `sign_in_sign_ups` limits in its config, run `supabase start`, and apply the three SQL files with `psql`. Then:

```bash
cd tests && npm install && npx playwright install chromium
```
```bash
export SUPABASE_PUBLISHABLE_KEY=… SUPABASE_SECRET_KEY=…   # from "supabase status"
```
```bash
npm run backend && npm run browser
```

To look at the site locally: `node tests/server.mjs`, then open http://127.0.0.1:4173.
