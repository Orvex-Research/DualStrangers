# Security

## Model

- **The browser is not trusted.** It has no write access to any table. Every change goes through a database function that works out the caller from their verified token (`auth.uid()`) and checks status, membership, country and rate limits.
- **Row Level Security is on for every table.** A guest reads only their own rows and conversations they belong to.
- **Staff cannot read private chats.** Text chats, like video, go directly between the two browsers over an encrypted WebRTC connection. The database has no table for them, so nobody can read them later. A test checks that chat text never leaves in a server request.
- **Staff roles live in the database** and are checked on every call. Roles for anonymous accounts are ignored. Hard limits on Support Admin and Moderator are database constraints.
- **Official support needs consent.** A conversation opens after the visitor accepts or asks for help. Video needs a second acceptance, and the signalling channel does not open without it. Staff are always labelled, joining is announced, and actions are logged.
- **User text is never treated as HTML**, and the Content-Security-Policy blocks inline scripts.
- **Photos** are redrawn in the browser, which removes GPS data, and limited to five files per person. Photo links are public to anyone who has the address.

- **Reported chats are the reporter's copy.** Since nothing is stored, nobody can verify it, and the console says so. Treat it as a statement, not as proof.
- **No secret listening.** Staff can join a live chat only after both people agree. The database refuses the connection otherwise, and either person can remove staff. “Speak now” needs no agreement because it is one way: staff send, and receive no picture, sound or text. Do not remove this: secretly watching private calls is a crime in many countries.
- **Connection details** (IP address, country, browser, and battery level if switched on) are deleted 30 days after the last visit, except for banned accounts. Only staff who may moderate see the IP address and browser. The privacy notice says so.
- **The word filter runs in the browser**, because messages never reach the server. Someone with technical skill can bypass it, but the other person's browser then hides the message. Only the matched word is sent to the server.
- **Shared photos and voice notes are not checked by anyone.** That is why they are off at first, blurred until tapped, and never saved automatically.
- **Configuration lives in GitHub Actions secrets**, not in this repository. The project URL and publishable key still reach every visitor's browser, because the browser talks to Supabase directly. That is how Supabase is designed, and access rules, not secrecy, protect the data. The key that must stay secret is `sb_secret_…`, which this project never uses.
- **GitHub Pages cannot send security headers.** The Content-Security-Policy is therefore in each page, narrowed to your Supabase project when publishing. Protection against being framed by other sites is done by script, which is weaker than a header. If the domain runs through Cloudflare, add the header `X-Frame-Options: DENY` under Rules → Transform Rules → Modify Response Header.

## Checklist before launch


- [ ] Anonymous sign-ins on, Realtime public access off
- [ ] Two-factor sign-in on the Supabase, GitHub, Cloudflare and domain accounts
- [ ] Long, unique staff passwords
- [ ] No `sb_secret_…` or `service_role` key in this repository or in its secrets
- [ ] Country detection verified (SETUP step 7), if you use it
- [ ] Someone is available every day to review reports, "may be under 18" first
- [ ] A process for suspected child abuse material: who reports it, to which authority, how fast
- [ ] A lawyer has read the Privacy and Terms pages, and checked the age-verification rules of the countries you serve
- [ ] Contact email set under Admin → Settings

## Known limits

- **Age is self-declared.** Entering an age under 18 suspends the account, but nobody's age is verified. Several countries require more for services like this.
- **A banned person can return** as a new guest by clearing their browser. CAPTCHA slows this down. Stopping it needs identity or device checks, which this design does not have.
- **Calls are not recorded or watched**, so moderation depends on reports and the reporter's copy of the chat. Moderators cannot see what happened on camera.
- **Direct video and text chats reveal IP addresses** to the other person, unless relay-only is on.
- **Guest sign-in tokens are stored in LocalStorage** by the Supabase library, which is how a guest is restored in the same browser. The server verifies them. Staff sessions use sessionStorage and end with the tab.
- **Staff two-factor sign-in is not built in.**
- **Pairing takes one lock at a time.** This is simple and correct, but it was tested with 24 simultaneous searches, not thousands.
