# DualStrangers.cv

Random video and text chat between adults, anywhere in the world. No sign-up. Static files on Cloudflare Pages, everything else in Supabase. No framework, build step or server to run.

- **To go live:** follow [docs/SETUP.md](docs/SETUP.md) in order.
- **Security model and checklist:** [docs/SECURITY.md](docs/SECURITY.md)
- **Tests, results and limits:** [docs/TESTING.md](docs/TESTING.md)

| Path | What it is |
|---|---|
| `public/` | The website. Cloudflare Pages publishes this folder as it is. |
| `public/admin/` | The admin console: Dashboard, Live Center, Users, Reports, Support, Matching, Countries, Roles, Logs, Branding, Settings |
| `functions/` | Two small Cloudflare Pages Functions: `/config.js` (settings from environment variables) and `/brand/…` (logo and icon) |
| `.env.example` | The environment variables the site needs |
| `supabase/migrations/` | Database: tables, server-side rules, access policies. Run in order. |
| `supabase/functions/turn-credentials/` | Optional: short-lived TURN credentials |
| `tests/` | Developer tests. Not published and not needed to run the site. |

## How it works

1. A visitor presses Start. Supabase Anonymous Auth gives the browser an identity and `enter()` creates a profile.
2. `start_search()` puts them in `video_queue` and pairs them with a random eligible person. One database lock covers pairing, and a primary key makes it impossible to be in two sessions.
3. Both browsers join the private Realtime channel `session:<id>` and exchange WebRTC offers, answers and ICE candidates. Audio, video and text chat then travel directly between the browsers.
4. `session_ping()` keeps the session alive. If a browser disappears, the session ends within about 90 seconds, or at once when the tab closes normally.
5. Chat text exists only on the two open pages. It is cleared when a new stranger arrives or the page closes. A moderator sees it only if someone attaches their own copy to a report.
