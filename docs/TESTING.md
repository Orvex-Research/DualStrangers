# Tests

## Results, 23 December 2026

Run against a complete local Supabase stack (Postgres 17, Auth, Realtime, Storage, API gateway, Edge Runtime) and Chromium with simulated cameras.

The browser tests run on the output of `scripts/build.mjs`, the same step the publish workflow uses.

| Suite | Result | Covers |
|---|---|---|
| `backend.test.mjs` | 36 of 36 passed | Guest sign-in and validation, refused direct writes, every staff function refused to guests, preferences, 24 simultaneous searches, skip cooldown, blocks, switches, balance, no storage for chat text, live country totals, branding access, IP blocks, country choice, word filter, manual connection, staff joining only with two yeses, gender lock, reports, bans, role limits, country blocking, support consent, private channels, photo storage, account deletion, retention |
| `browser.test.mjs` | 24 of 24 passed | All public pages, 404, a real two-way WebRTC call (desktop and phone size), chat, read receipts, camera off, Next, End, text chat that never reaches a server and is cleared for the next stranger, reports, photo upload, under-18 refusal, account deletion, a reload that keeps the call and chat, an emergency where staff speak without seeing the callers, a three-person call with staff, a photo sent without reaching the server, the word filter, devices without a camera or microphone, themes, every admin page, replacing and restoring the icon, search engine markup, refusal of secret keys, support text and video, ban, country notice, CAPTCHA token sent (simulated Turnstile), no console or CSP errors |
| Edge Function, by hand | Passed | Refuses no token, a bad token, and someone not in a call. Passes a caller who is in a call. |

## Not tested

- The hosted Supabase project and the live domain. The SQL has to be run there first.
- Whether hosted Supabase passes on `cf-ipcountry`. Tests set the header themselves. See SETUP step 7.
- Calls between two real networks, real cameras, Safari and Firefox.
- Real TURN credentials from Cloudflare, and real Turnstile.
- Load.
- The publish workflow on GitHub itself.
- How Google indexes or ranks the site.

## Run them

Needs Docker, Node 22, `psql` and the Supabase CLI. Tests refuse to run against a hosted project, because they delete all data first. In a scratch folder, run `supabase init`, enable anonymous sign-ins and raise the `anonymous_users` and `sign_in_sign_ups` limits in its config, run `supabase start`, and apply `supabase/setup.sql` with `psql`. Then:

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

## Speed with many people

Measured on a 4-core test machine, database only, with 40,000 simulated accounts, 10,000 live calls and 3,000 people waiting. It does not test Supabase Realtime, video or a hosted plan.

| Request | Before update 4 | After |
|---|---|---|
| Press Start | 17 per second | 266 per second |
| Ask "am I matched yet?" | 34 per second | 3,266 per second |

Every open chat page also holds one Realtime connection. [Supabase limits these per plan](https://supabase.com/docs/guides/realtime/limits): 200 on Free, 10,000 on Pro and Team, more by agreement on Enterprise.
