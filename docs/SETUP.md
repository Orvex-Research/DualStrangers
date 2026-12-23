# Setup guide

Do these steps in order. Steps 1 to 6 are required.

## 1. Create the database

In the [Supabase dashboard](https://supabase.com/dashboard), open **SQL Editor**. For each file below, paste the whole content into a new query and press **Run**:

1. `supabase/migrations/20261223000001_schema.sql`
2. `supabase/migrations/20261223000002_functions.sql`
3. `supabase/migrations/20261223000003_security.sql`

They are safe to run again. If the third prints a notice that `pg_cron` is not available, turn on **pg_cron** under Database → Extensions and run the third file again. It ends dead sessions and deletes old data every minute.

This also creates the photo storage (`avatars` bucket, 512 KB, JPEG and WebP only) and the Realtime publication. It also creates the `branding` bucket for the logo. There is nothing to set up by hand for these.

## 2. Turn on guest access

**Authentication → Sign In / Providers → Allow anonymous sign-ins: on.** Without this, no visitor can start a chat. Keep the Email provider on, because staff use it. Keep "Allow new users to sign up" on, because guests count as sign-ups. Someone who registers an email account gets no staff access from it.

Supabase allows 30 anonymous sign-ins per hour from one IP address. Phone networks often share an address between many people, so consider raising it under Authentication → Rate Limits, together with step 8.

## 3. Lock Realtime to private channels

**Realtime → Settings → Allow public access: off.** The site uses private channels only.

## 4. Create the first Owner

1. **Authentication → Users → Add user → Create new user.** Enter your email and a long, unique password. Tick **Auto Confirm User**.
2. In the SQL Editor, run this with your email and the name users should see:

   ```sql
   select private.create_first_owner('you@example.com', 'Your name');
   ```

It works once. After an Owner exists it refuses, and the website cannot call it. Add other staff the same way (step 4.1), then give them a role under **Admin → Admin roles**.

| Role | By default |
|---|---|
| Owner Admin | Everything, including other Owners, Super Admins and what each role may do |
| Super Admin | All settings, moderation, support; may appoint Moderators and Support Admins |
| Moderator | Users, suspensions, bans, reports, support, Live Center |
| Support Admin | Live Center, user profiles, support. Can never be given settings, bans or reports |

## 5. Publish on Cloudflare Pages

1. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git**. Choose `Orvex-Research/DualStrangers`.
2. Production branch: `main`. Framework preset: **None**. Build command: **leave empty**. Build output directory: **`public`**.
3. Under **Environment variables**, add:

   | Name | Value |
   |---|---|
   | `SUPABASE_URL` | Your project URL, from Supabase → Project Settings → API |
   | `SUPABASE_PUBLISHABLE_KEY` | The **publishable** key (starts with `sb_publishable_`) |

   Never enter an `sb_secret_` or `service_role` key. The site refuses to publish one.
4. **Save and Deploy.** Every later push to `main` deploys by itself. After changing a variable later, press **Retry deployment**.

GitHub Pages cannot run this site: it has no environment variables and cannot serve `/config.js` or `/brand/`. If GitHub Pages is on (repository → Settings → Pages), turn it off, or it competes for the domain.

Do not set the output directory to `/`: that would publish the SQL and test files too.

## 6. Connect DualStrangers.cv

1. In Cloudflare choose **Add a domain** and enter `dualstrangers.cv`. At the company where you bought the domain, replace the nameservers with the two Cloudflare shows you. A root domain needs this; it can take some hours.
2. In your Pages project: **Custom domains → Set up a custom domain → `dualstrangers.cv`**. Cloudflare adds the DNS record. Repeat for `www.dualstrangers.cv` if you want it.
3. Wait for "Active". HTTPS is automatic, and cameras work only over HTTPS.
4. In Supabase: **Authentication → URL Configuration → Site URL: `https://dualstrangers.cv`**.

Then open `https://dualstrangers.cv/admin/`, sign in, and try a video call between two devices on different networks.

## 7. Country blocking

Countries are read on the server from the `cf-ipcountry` header that Cloudflare, in front of Supabase, adds to each request. Supabase does not document this header, so **verify it before relying on it**:

1. Open **Admin → Country blocking**. The box at the top must name the country you are in. If it says detection is not working, blocking cannot work.
2. Check that the header cannot be faked. Pick a country you are not in (Japan in this example), add it to the block list, switch on **Enforce country blocking**, and run:

   ```bash
   curl -s -X POST https://YOUR-PROJECT.supabase.co/rest/v1/rpc/bootstrap -H "apikey: YOUR_PUBLISHABLE_KEY" -H "content-type: application/json" -H "cf-ipcountry: JP" -d "{}"
   ```

   The answer must contain `"blocked": false`. If it is `true`, your header was believed, so do not rely on this feature.

To use it: block or unblock countries there, then switch on **Enforce country blocking**. The list does nothing while that is off. Staff are never blocked. **Also block unknown countries** covers Tor and undetected addresses, but leave it off if the page says detection is not working, or everyone is blocked.

Limits: a VPN shows the VPN's country. Do not block the United States if you want to be found on Google, because Google's crawler connects from there. The pages themselves are static and still load in a blocked country, but show only a notice; sign-in to a profile, matching, chatting and calls are refused by the database. To refuse the pages too, add a rule under Cloudflare → Security → WAF. That does not replace this feature, because browsers talk to Supabase directly.

## 8. Bot protection (recommended before you advertise)

1. Cloudflare → **Turnstile → Add widget** for `dualstrangers.cv`. Copy the site key and secret key.
2. In Cloudflare Pages, add the **site key** as the variable `TURNSTILE_SITE_KEY` and redeploy.
3. Supabase → **Authentication → Attack Protection → Enable CAPTCHA protection → Turnstile**, and paste the **secret key** there.

The same check then protects staff sign-in. Right after step 3, try both a guest chat and `/admin/login/`. If either fails, turn the protection off in Supabase again: both work without it.

## 9. TURN (optional, costs money)

Without TURN, some calls cannot connect, mainly on mobile, office and hotel networks. Cloudflare lists TURN at $0.05 per GB sent to users.

1. Cloudflare → **Realtime → TURN Server → Create**. Copy the key ID and API token.
2. With the [Supabase CLI](https://supabase.com/docs/guides/cli), from this repository:

   ```bash
   supabase login
   ```
   ```bash
   supabase link --project-ref YOUR-PROJECT
   ```
   ```bash
   supabase secrets set TURN_KEY_ID=your_key_id TURN_KEY_API_TOKEN=your_token
   ```
   ```bash
   supabase functions deploy turn-credentials --no-verify-jwt
   ```

   The function checks the caller itself: it gives credentials only to someone in a call right now.
3. **Admin → Settings → Video connections → Short-lived TURN credentials: on.**

With TURN working you can also switch on **Relay-only calls**, which hides people's IP addresses from each other and sends all video through TURN, at that price.

## 10. Gender and matching

**Admin → Gender and matching.** Three switches per gender: *On profiles* (people can choose it), *May enter the queue* (they can be matched), *Can be searched for* (others can ask for it). Below are the "Any" switch, skip cooldown, and two optional balance rules. Balance only changes the order among eligible people. It never overrides a preference.

## 11. Logo and icons

**Admin → Branding.** Replace the app icon (browser tab, home screen, Google), the header logo and the picture shown when a link is shared. Each has **Restore original**.

## 12. Google

The pages have their own titles, descriptions, canonical addresses, structured data, a sitemap and text that Google can read. Google still has to be told:

1. Open [Google Search Console](https://search.google.com/search-console), add a **Domain** property for `dualstrangers.cv`, and add the TXT record it shows under Cloudflare → DNS.
2. **Sitemaps → `sitemap.xml` → Submit.**
3. **URL Inspection:** enter `https://dualstrangers.cv/`, then `/video/` and `/text/`, and press **Request indexing** for each.

Indexing usually takes days to weeks. **Nobody can guarantee the first page.** "Random video chat" is a very competitive search with long-established sites. Searches for the name DualStrangers are realistic first. Higher places come from other sites linking to you, people returning, and new useful pages over time. Do not buy links: Google penalises it.

## Costs

| Service | Free plan | Paid |
|---|---|---|
| Cloudflare Pages | Pages and files are free. Functions (settings and logo) include 100,000 requests a day | |
| Supabase | 200 people connected at once, 50,000 monthly users, 500 MB database, 2 million Realtime messages a month. Paused after a week without activity. | Pro from $25 a month: 500 connections included, then $10 per 1,000 |
| TURN | | $0.05 per GB (Cloudflare) |

Prices were read from the providers' sites in December 2026. Each open page uses one connection, so **about 200 people online at once is the ceiling of the free plan.**
