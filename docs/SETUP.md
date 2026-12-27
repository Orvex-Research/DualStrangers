# Setup guide

Do these steps in order. Steps 1 to 6 are required.

## 1. Create the database

In the [Supabase dashboard](https://supabase.com/dashboard), open **SQL Editor → New query**. Copy the whole of [`supabase/setup.sql`](../supabase/setup.sql) (use GitHub's **Copy raw file** button), paste it, and press **Run**. "Success. No rows returned" means it worked.

It is safe to run again. If it prints a notice that `pg_cron` is not available, turn on **pg_cron** under Database → Extensions and run it again. It ends dead sessions and deletes old data every minute.

This also creates the photo storage (`avatars` bucket, 512 KB, JPEG and WebP only) and the Realtime publication. It also creates the `branding` bucket for the logo. There is nothing to set up by hand for these.

**Already running an older version?** Run the update files you have not run yet, in order, the same way: [`update-1.sql`](../supabase/update-1.sql) (control centre), then [`update-2.sql`](../supabase/update-2.sql) (safety tools), then [`update-3.sql`](../supabase/update-3.sql) (delete accounts, clear the log), then [`update-4.sql`](../supabase/update-4.sql) (faster matching for big crowds), then [`update-5.sql`](../supabase/update-5.sql) (staff are not counted as visitors), then [`update-6.sql`](../supabase/update-6.sql) (ads, and meeting again when alone). They keep your data and settings.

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

## 5. Publish on GitHub Pages

The workflow `.github/workflows/publish.yml` prepares and publishes it.

1. **Settings → Secrets and variables → Actions → New repository secret.** Add two:

   | Name | Secret |
   |---|---|
   | `SUPABASE_URL` | Your project URL, from Supabase → Project Settings → API |
   | `SUPABASE_PUBLISHABLE_KEY` | The **publishable** key (starts with `sb_publishable_`) |

   Never enter an `sb_secret_` or `service_role` key. The workflow refuses to publish one.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions.** With "Deploy from a branch" the pages appear, but nobody can chat, because the settings are missing.
3. **Actions → Publish website → Run workflow.** After about a minute it turns green and the site is live.

Every later push to `main` publishes by itself. After changing a secret, run the workflow again. It also runs once a day. GitHub pauses that daily run after 60 days without changes to the repository; press **Enable workflow** if it does.

A private repository needs a paid GitHub plan for Pages.

## 6. Domain

`dualstrangers.cv` must be entered under **Settings → Pages → Custom domain**. If the domain uses Cloudflare:

- **SSL/TLS → Overview:** Full.
- **SSL/TLS → Edge Certificates → Always Use HTTPS:** on. Cameras work only over HTTPS.

In Supabase: **Authentication → URL Configuration → Site URL: `https://dualstrangers.cv`**.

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
2. On GitHub, add the **site key** as the secret `TURNSTILE_SITE_KEY` and run the workflow again.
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

### Country choice, photos, voice notes, bad words

- **Gender and matching → Let people choose a country:** adds a country list to the start screen. Off hides it. Leave it off until there are enough people online, because it splits them into small groups.
- **Settings → Photos and voice notes:** both are off at first. They go from device to device. Received photos are blurred until tapped, and people can save a copy on their own device.
- **Settings → Bad words:** the list, the number of warnings and the length of the block (60 minutes). It checks text, not speech.

### Control centre

- **Live Center → Connect the two:** tick two people who are waiting. It respects blocks and whom each of them wants to meet.
- **Speak now:** for emergencies. Both people see and hear you at once, without a request. You receive nothing from them unless both press “Let them see and hear us”. You can also end their chat from there.
- **Ask to see and hear:** enter a live chat as a third person. Both people must agree, and both see you as DualStrangers staff.
- **Help alerts:** a person in a chat can press Report → Call our staff. Their chat turns red in the Live Center and it makes a sound while that page is open.
- **Talk to someone:** sends an official invitation to a random online person, by gender and country.
- **IP blocks:** check on that page that your own address is shown correctly before relying on it. Mobile networks share addresses, so prefer short blocks.

## 11. Logo, icons and colours

**Admin → Appearance** has 20 colour themes and a picker for your own colours.

**Admin → Branding.** Replace the app icon (browser tab, home screen, Google), the header logo and the picture shown when a link is shared. Each has **Restore original**. Visitors see a change at once. Link previews and Google use the copy published once a day.

## 12. Google

The pages have their own titles, descriptions, canonical addresses, structured data, a sitemap and text that Google can read. Google still has to be told:

1. Open [Google Search Console](https://search.google.com/search-console), add a **Domain** property for `dualstrangers.cv`, and add the TXT record it shows to the domain's DNS.
2. **Sitemaps → `sitemap.xml` → Submit.**
3. **URL Inspection:** enter `https://dualstrangers.cv/`, then `/video/` and `/text/`, and press **Request indexing** for each.

Do the same for `/meet-new-people/`, `/ometv-alternative/` and the language pages (`/es/`, `/pt/`, `/fr/`, `/de/`, `/tr/`, `/id/`, `/hi/`, `/bn/`). Bing and other engines that support IndexNow are told automatically after every publish.

**What runs by itself:** after every publish and once a day, the workflow checks every page of the live site (does it open, title, description, language links, structured data, settings). If something is wrong, the run turns red and GitHub emails you. The sitemap carries the date each page really changed.

The comparison page `/alternatives/` names the day it was checked. Read the other sites again every few months and update `scripts/pages/pages.py`.

Indexing usually takes days to weeks. **Nobody can guarantee the first page.** "Random video chat" is a very competitive search with long-established sites. Searches for the name DualStrangers are realistic first. Higher places come from other sites linking to you, people returning, and new useful pages over time. Do not buy links: Google penalises it.

## Costs

| Service | Free plan | Paid |
|---|---|---|
| GitHub Pages | Free for a public repository. GitHub sets a soft limit of 100 GB of traffic a month, and its terms do not allow it as free hosting for an online business | GitHub Pro for a private repository |
| Supabase | 200 people connected at once, 50,000 monthly users, 500 MB database, 2 million Realtime messages a month. Paused after a week without activity. | Pro from $25 a month: 500 connections included, then $10 per 1,000 |
| TURN | | $0.05 per GB (Cloudflare) |

Prices were read from the providers' sites in December 2026. Each open page uses one connection, so **about 200 people online at once is the ceiling of the free plan.**

## Ads

Everything is in the admin console under **Ads**. It needs [`update-6.sql`](../supabase/update-6.sql).

- **Google AdSense:** home pages only. The publisher ID is in `scripts/pages/ads.json`; it puts the verification tag on the home pages and creates `ads.txt`. After Google approves the site, create one responsive display ad unit and enter its number in the console. Leave Auto ads off, so that ads appear only where this site puts them. [Google does not allow ads on screens made for private communication](https://support.google.com/adsense/answer/1346295), so chat pages never carry Google's code. Visitors in Europe get no Google ad until a certified consent message is set up. The home pages use a wider content security policy, because Google's code needs it.
- **Your own ad:** a picture, a text and a link, shown before the first search or after a number of skips or people. Never during a chat. Do not use it for ad network code.
