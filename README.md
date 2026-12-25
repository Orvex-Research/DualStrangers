# DualStrangers.cv

Random video and text chat between adults, anywhere in the world. No sign-up. Static files on GitHub Pages, everything else in Supabase. No framework, no packages, no server to run.

- **To go live:** follow [docs/SETUP.md](docs/SETUP.md) in order.
- **Security model and checklist:** [docs/SECURITY.md](docs/SECURITY.md)
- **Tests, results and limits:** [docs/TESTING.md](docs/TESTING.md)

| Path | What it is |
|---|---|
| `index.html`, `video/`, `text/`, `assets/`, … | The website |
| `scripts/build.mjs`, `.github/workflows/publish.yml` | Publish the website to GitHub Pages |
| `admin/` | The admin console: Dashboard, Live Center, Users, Reports, Support, Matching, Countries, Roles, Logs, Branding, Settings |
| `.env.example` | The settings the site needs, stored as GitHub Actions secrets |
| `supabase/setup.sql` | The complete database in one file. Paste it into the Supabase SQL Editor. |
| `supabase/update-1.sql` | For a site that already runs: adds the control centre |
| `supabase/migrations/` | The same, in parts for developers |
| `supabase/functions/turn-credentials/` | Optional: short-lived TURN credentials |
| `scripts/pages/` | Texts of every page in nine languages. After a change: `python3 scripts/pages/pages.py` |
| `scripts/seo-check.mjs` | Daily check of the live site for search problems |
| `tests/` | Developer tests. Not published and not needed to run the site. |

## How it works

1. A visitor presses Start. Supabase Anonymous Auth gives the browser an identity and `enter()` creates a profile.
2. `start_search()` puts them in `video_queue` and pairs them with a random eligible person. One database lock covers pairing, and a primary key makes it impossible to be in two sessions.
3. Both browsers join the private Realtime channel `session:<id>` and exchange WebRTC offers, answers and ICE candidates. Audio, video and text chat then travel directly between the browsers.
4. `session_ping()` keeps the session alive. If a browser disappears, the session ends within about 90 seconds, or at once when the tab closes normally.
5. Chat text exists only on the two open pages. It is cleared when a new stranger arrives or the page closes. A moderator sees it only if someone attaches their own copy to a report.
