# DualStrangers.cv

Random video and text chat between adults, anywhere in the world. No sign-up. Static files on Cloudflare Pages, everything else in Supabase. No framework, build step or server.

- **To go live:** follow [docs/SETUP.md](docs/SETUP.md) in order.
- **Security model and checklist:** [docs/SECURITY.md](docs/SECURITY.md)
- **Tests, results and limits:** [docs/TESTING.md](docs/TESTING.md)

| Path | What it is |
|---|---|
| `public/` | The website. Cloudflare Pages publishes this folder as it is. |
| `public/admin/` | The admin console: Dashboard, Live Center, Users, Reports, Support, Matching, Countries, Roles, Logs, Settings |
| `public/assets/js/config.js` | Supabase URL and publishable key (both public by design) |
| `supabase/migrations/` | Database: tables, server-side rules, access policies. Run in order. |
| `supabase/functions/turn-credentials/` | Optional: short-lived TURN credentials |
| `tests/` | Developer tests. Not published and not needed to run the site. |

## How it works

1. A visitor presses Start. Supabase Anonymous Auth gives the browser an identity and `enter()` creates a profile.
2. `start_search()` puts them in `video_queue` and pairs them with a random eligible person. One database lock covers pairing, and a primary key makes it impossible to be in two sessions.
3. Both browsers join the private Realtime channel `session:<id>` and exchange WebRTC offers, answers and ICE candidates. Audio and video then travel between the browsers.
4. `session_ping()` keeps the session alive. If a browser disappears, the session ends within about 90 seconds, or at once when the tab closes normally.
5. Private messages go through `send_message()`. Staff have no way to read them, except the copy a participant attaches to a report.
