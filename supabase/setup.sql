-- DualStrangers.cv: complete database setup in one file.
-- Supabase → SQL Editor → New query → paste everything → Run. Safe to run again.
-- Made from the files in supabase/migrations/. Change those, then rebuild this:
--   see tests/backend.test.mjs, which checks that both are the same.

-- DualStrangers.cv — 1/3: tables, indexes, seed configuration.
-- Safe to run more than once. Run the three files in order in the Supabase SQL Editor.

create schema if not exists private;

-- ───────────────────────── Configuration ─────────────────────────

create table if not exists public.gender_options (
  code          text primary key check (code ~ '^[a-z][a-z0-9_]{1,19}$' and code <> 'any'),
  label         text not null check (char_length(label) between 1 and 30),
  enabled       boolean not null default true,   -- selectable on a profile
  queue_enabled boolean not null default true,   -- people of this gender may enter the queue
  seek_enabled  boolean not null default true,   -- people may ask to be matched with this gender
  sort_order    int not null default 100,
  created_at    timestamptz not null default now()
);
insert into public.gender_options (code, label, sort_order) values
  ('male', 'Male', 10), ('female', 'Female', 20), ('other', 'Other', 30)
on conflict (code) do nothing;

create table if not exists public.platform_settings (
  key        text primary key,
  value      jsonb not null,
  kind       text not null check (kind in ('bool', 'int', 'text', 'ice')),
  min_value  int,
  max_value  int,
  is_public  boolean not null default false,
  section    text not null check (section in ('platform', 'matching', 'country', 'safety', 'network')),
  label      text not null,
  help       text not null default '',
  sort_order int not null default 100,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.platform_settings (key, value, kind, min_value, max_value, is_public, section, label, help, sort_order) values
  ('maintenance_mode', 'false', 'bool', null, null, true, 'platform', 'Maintenance mode', 'Stops new matches for everyone except staff.', 10),
  ('video_enabled', 'true', 'bool', null, null, true, 'platform', 'Random video chat', 'Allow people to search for a video stranger.', 20),
  ('text_enabled', 'true', 'bool', null, null, true, 'platform', 'Random text chat', 'Allow people to search for a text stranger.', 30),
  ('support_enabled', 'true', 'bool', null, null, true, 'platform', 'Support requests', 'Allow people to open support requests.', 40),
  ('show_online_count', 'true', 'bool', null, null, true, 'platform', 'Show online count', 'Show the real number of people online on the public site.', 50),
  ('contact_email', '""', 'text', 0, 120, true, 'platform', 'Contact email', 'Shown on the support and privacy pages. Leave empty to hide it.', 60),
  ('any_matching_enabled', 'true', 'bool', null, null, true, 'matching', 'Allow "Any" matching', 'Let people search without a gender preference.', 10),
  ('skip_cooldown_minutes', '30', 'int', 0, 10080, false, 'matching', 'Skip cooldown (minutes)', 'How long a skipped pair is kept apart.', 20),
  ('prefer_opposite_gender', 'false', 'bool', null, null, false, 'matching', 'Balance: prefer a different gender', 'When several people are eligible, try someone of a different gender first. Never overrides a preference.', 30),
  ('priority_wait_seconds', '30', 'int', 0, 600, false, 'matching', 'Balance: long-wait priority (seconds)', 'People waiting longer than this are matched first. 0 turns it off.', 40),
  ('gender_change_cooldown_hours', '24', 'int', 0, 8760, false, 'matching', 'Gender change cooldown (hours)', 'How long before a person can change their gender again.', 50),
  ('country_blocking_enabled', 'false', 'bool', null, null, false, 'country', 'Enforce country blocking', 'Refuse access from the countries on the block list.', 10),
  ('block_unknown_country', 'false', 'bool', null, null, false, 'country', 'Also block unknown countries', 'Refuse access when the country cannot be determined, including Tor.', 20),
  ('auto_suspend_reports', '5', 'int', 0, 100, false, 'safety', 'Auto-suspend after reports', 'Different people reporting one account within 24 hours before it is suspended for review. 0 turns it off.', 10),
  ('auto_suspend_hours', '24', 'int', 1, 720, false, 'safety', 'Auto-suspension length (hours)', '', 20),
  ('match_record_days', '7', 'int', 1, 90, true, 'safety', 'Match record retention (days)', 'How long we remember that two people were matched, so that they can still report or block each other. Chat text is never stored.', 30),
  ('inactive_guest_days', '90', 'int', 7, 3650, true, 'safety', 'Inactive guest removal (days)', 'Guest accounts unused for this long are deleted. Banned guests, and guests with an uploaded photo, are kept.', 40),
  ('ice_servers', '[{"urls":["stun:stun.cloudflare.com:3478","stun:stun.l.google.com:19302"]}]', 'ice', null, null, false, 'network', 'ICE servers', 'JSON list of STUN/TURN servers. Any TURN password here is visible to people in a call.', 10),
  ('turn_edge_function', 'false', 'bool', null, null, false, 'network', 'Short-lived TURN credentials', 'Ask the turn-credentials Edge Function for Cloudflare TURN credentials. Deploy the function first.', 20),
  ('relay_only', 'false', 'bool', null, null, false, 'network', 'Relay-only calls', 'Hide people''s IP addresses from each other. Calls fail unless TURN is configured.', 30)
on conflict (key) do nothing;

-- ───────────────────────── People ─────────────────────────

create table if not exists public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  display_name       text not null check (char_length(display_name) between 2 and 24),
  gender             text references public.gender_options (code) on update cascade,
  age                int check (age between 18 and 99),
  avatar_path        text check (avatar_path is null or char_length(avatar_path) <= 120),
  bio                text not null default '' check (char_length(bio) <= 160),
  is_guest           boolean not null default true,
  onboarded          boolean not null default false,
  adult_confirmed_at timestamptz,
  gender_changed_at  timestamptz,
  status             text not null default 'active' check (status in ('active', 'suspended', 'banned')),
  status_reason      text check (char_length(status_reason) <= 300),
  suspended_until    timestamptz,                -- null while suspended = until staff lift it
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (not onboarded or (gender is not null and age is not null and adult_confirmed_at is not null))
);
create index if not exists profiles_status_idx on public.profiles (status) where status <> 'active';
create index if not exists profiles_name_idx on public.profiles (lower(display_name) text_pattern_ops);
create index if not exists profiles_created_idx on public.profiles (created_at desc);
create index if not exists profiles_gender_idx on public.profiles (gender);

create table if not exists public.user_preferences (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  seeking    text not null default 'any',
  updated_at timestamptz not null default now()
);

-- Kept apart from profiles: it changes every few seconds.
create table if not exists public.user_presence (
  user_id      uuid primary key references public.profiles (id) on delete cascade,
  last_seen_at timestamptz not null default now(),
  country      text                               -- for staff totals; never shown to other visitors
);
create index if not exists user_presence_seen_idx on public.user_presence (last_seen_at desc);

create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index if not exists blocks_reverse_idx on public.blocks (blocked_id);

-- ───────────────────────── Who met whom ─────────────────────────
-- Chat text travels directly between the two browsers and is never sent here.
-- These rows only remember the pair, so that a report or block reaches the right person.

create table if not exists public.conversations (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);
create index if not exists conversations_created_idx on public.conversations (created_at);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  primary key (conversation_id, user_id)
);
create index if not exists conversation_members_user_idx on public.conversation_members (user_id);

-- ───────────────────────── Matching and calls ─────────────────────────

create table if not exists public.video_queue (
  user_id      uuid primary key references public.profiles (id) on delete cascade,
  mode         text not null check (mode in ('video', 'text')),
  gender       text not null,
  seeking      text not null,
  client_id    uuid not null,                     -- the browser tab that is searching
  joined_at    timestamptz not null default now(),
  last_ping_at timestamptz not null default now()
);
create index if not exists video_queue_mode_idx on public.video_queue (mode, gender);

create table if not exists public.video_sessions (
  id              uuid primary key default gen_random_uuid(),
  mode            text not null check (mode in ('video', 'text')),
  conversation_id uuid references public.conversations (id) on delete set null,
  user_a          uuid references public.profiles (id) on delete set null,
  user_b          uuid references public.profiles (id) on delete set null,
  status          text not null default 'connecting' check (status in ('connecting', 'connected', 'ended')),
  created_at      timestamptz not null default now(),
  connected_at    timestamptz,
  ended_at        timestamptz,
  end_reason      text,
  ended_by        uuid,
  check (user_a is distinct from user_b or user_a is null)
);
create index if not exists video_sessions_live_idx on public.video_sessions (created_at desc) where status <> 'ended';
create index if not exists video_sessions_pair_idx on public.video_sessions (least(user_a, user_b), greatest(user_a, user_b), ended_at desc);
create index if not exists video_sessions_b_idx on public.video_sessions (user_b);
create index if not exists video_sessions_conv_idx on public.video_sessions (conversation_id);

-- The primary key guarantees that nobody is ever in two sessions at once.
create table if not exists public.active_session_members (
  user_id      uuid primary key references public.profiles (id) on delete cascade,
  session_id   uuid not null references public.video_sessions (id) on delete cascade,
  client_id    uuid not null,
  last_ping_at timestamptz not null default now()
);
create index if not exists active_session_members_session_idx on public.active_session_members (session_id);

-- ───────────────────────── Moderation ─────────────────────────

create table if not exists public.reports (
  id              bigint generated always as identity primary key,
  reporter_id     uuid references public.profiles (id) on delete set null,
  reported_id     uuid references public.profiles (id) on delete set null,
  reporter_name   text not null,
  reported_name   text not null,
  conversation_id uuid references public.conversations (id) on delete set null,
  session_mode    text,
  category        text not null check (category in ('underage', 'nudity', 'harassment', 'hate', 'violence', 'scam', 'impersonation', 'other')),
  details         text not null default '' check (char_length(details) <= 1000),
  evidence        jsonb,                          -- the reporter's own copy of the chat, if they attached it
  status          text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  staff_note      text check (char_length(staff_note) <= 1000),
  handled_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists reports_status_idx on public.reports (status, created_at desc);
create index if not exists reports_reported_idx on public.reports (reported_id, created_at desc);
create index if not exists reports_reporter_idx on public.reports (reporter_id);

create table if not exists public.notifications (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       text not null check (kind in ('support', 'account')),
  title      text not null,
  body       text not null default '',
  link       text,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, id desc);

create table if not exists public.country_blocks (
  country_code text primary key check (country_code ~ '^[A-Z]{2}$'),
  reason       text not null default '' check (char_length(reason) <= 200),
  blocked_by   uuid,
  created_at   timestamptz not null default now()
);
-- Totals only: no user, address or browser is stored with an attempt.
create table if not exists public.country_block_attempts (
  country_code text not null,
  day          date not null default current_date,
  attempts     bigint not null default 0,
  last_at      timestamptz not null default now(),
  primary key (country_code, day)
);

-- ───────────────────────── Staff ─────────────────────────

create table if not exists public.admin_roles (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  role         text not null check (role in ('owner', 'super_admin', 'moderator', 'support')),
  display_name text not null check (char_length(display_name) between 2 and 40),
  granted_by   uuid,
  created_at   timestamptz not null default now()
);

create table if not exists public.admin_role_permissions (
  role       text not null check (role in ('super_admin', 'moderator', 'support')),
  permission text not null check (permission in ('live.view', 'users.view', 'users.moderate', 'users.ban', 'reports.manage',
               'support.handle', 'matching.manage', 'countries.manage', 'settings.manage', 'staff.assign', 'audit.view')),
  primary key (role, permission),
  -- Hard limits that not even the Owner can switch on by mistake.
  check (role <> 'support' or permission in ('live.view', 'users.view', 'support.handle')),
  check (role <> 'moderator' or permission not in ('settings.manage', 'countries.manage', 'matching.manage', 'staff.assign'))
);
do $$ begin
  if not exists (select 1 from public.admin_role_permissions) then
    insert into public.admin_role_permissions (role, permission) values
      ('super_admin', 'live.view'), ('super_admin', 'users.view'), ('super_admin', 'users.moderate'), ('super_admin', 'users.ban'),
      ('super_admin', 'reports.manage'), ('super_admin', 'support.handle'), ('super_admin', 'matching.manage'),
      ('super_admin', 'countries.manage'), ('super_admin', 'settings.manage'), ('super_admin', 'staff.assign'), ('super_admin', 'audit.view'),
      ('moderator', 'live.view'), ('moderator', 'users.view'), ('moderator', 'users.moderate'), ('moderator', 'users.ban'),
      ('moderator', 'reports.manage'), ('moderator', 'support.handle'),
      ('support', 'live.view'), ('support', 'users.view'), ('support', 'support.handle');
  end if;
end $$;

create table if not exists public.admin_audit_logs (
  id          bigint generated always as identity primary key,
  actor_id    uuid,
  actor_name  text not null,
  actor_role  text not null,
  action      text not null,
  target_type text,
  target_id   text,
  details     jsonb not null default '{}',
  created_at  timestamptz not null default now()
);
create index if not exists admin_audit_logs_created_idx on public.admin_audit_logs (created_at desc);
create index if not exists admin_audit_logs_target_idx on public.admin_audit_logs (target_id);

-- ───────────────────────── Official support ─────────────────────────

create table if not exists public.support_requests (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  origin       text not null check (origin in ('user', 'admin')),
  subject      text not null check (char_length(subject) between 3 and 80),
  message      text not null check (char_length(message) between 1 and 1000),
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  admin_id     uuid,
  created_at   timestamptz not null default now(),
  responded_at timestamptz
);
create unique index if not exists support_requests_one_pending on public.support_requests (user_id, origin) where status = 'pending';
create index if not exists support_requests_status_idx on public.support_requests (status, created_at desc);

create table if not exists public.support_conversations (
  id                 uuid primary key default gen_random_uuid(),
  request_id         uuid not null unique references public.support_requests (id) on delete cascade,
  user_id            uuid not null references public.profiles (id) on delete cascade,
  admin_id           uuid,                        -- the staff member now in the conversation
  admin_name         text not null,
  status             text not null default 'active' check (status in ('active', 'closed')),
  video_status       text not null default 'none' check (video_status in ('none', 'invited', 'accepted')),
  user_last_read_at  timestamptz not null default now(),
  admin_last_read_at timestamptz not null default now(),
  created_at         timestamptz not null default now(),
  last_message_at    timestamptz not null default now(),
  closed_at          timestamptz
);
create index if not exists support_conversations_user_idx on public.support_conversations (user_id);
create index if not exists support_conversations_status_idx on public.support_conversations (status, last_message_at desc);

create table if not exists public.support_messages (
  id              bigint generated always as identity primary key,
  conversation_id uuid not null references public.support_conversations (id) on delete cascade,
  sender_kind     text not null check (sender_kind in ('user', 'admin', 'system')),
  sender_id       uuid,
  sender_name     text not null,
  body            text not null check (char_length(body) between 1 and 1000),
  created_at      timestamptz not null default now()
);
create index if not exists support_messages_conv_idx on public.support_messages (conversation_id, id);

create table if not exists private.rate_limits (
  user_id      uuid not null,
  action       text not null,
  window_start timestamptz not null default now(),
  hits         int not null default 1,
  primary key (user_id, action)
);
-- DualStrangers.cv — 2/3: server-side rules.
-- Every write in the product goes through one of these functions. The caller is
-- always auth.uid(); no function accepts "who am I" as a parameter.

-- ═════════════════════════ Internal helpers (schema private) ═════════════════════════

create or replace function private.fail(p_code text) returns void
language plpgsql set search_path = '' as $$
begin raise exception using errcode = 'P0001', message = p_code; end $$;

create or replace function private.setting(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select value from public.platform_settings where key = p_key $$;
create or replace function private.flag(p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((private.setting(p_key))::boolean, false) $$;
create or replace function private.num(p_key text) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce((private.setting(p_key))::int, 0) $$;

create or replace function private.rate_limit(p_action text, p_max int, p_seconds int) returns void
language plpgsql security definer set search_path = '' as $$
declare v_hits int;
begin
  insert into private.rate_limits as r (user_id, action) values (auth.uid(), p_action)
  on conflict (user_id, action) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_seconds) then now() else r.window_start end
  returning hits into v_hits;
  if v_hits > p_max then perform private.fail('RATE_LIMITED'); end if;
end $$;

-- ── Staff ──
create or replace function private.staff_role() returns text
language sql stable security definer set search_path = '' as $$
  select r.role from public.admin_roles r
  where r.user_id = auth.uid() and not coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) $$;
create or replace function private.has_perm(p_permission text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.staff_role() = 'owner' or exists (
    select 1 from public.admin_role_permissions p
    where p.role = private.staff_role() and p.permission = p_permission), false) $$;
create or replace function private.require_perm(p_permission text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin if not private.has_perm(p_permission) then perform private.fail('FORBIDDEN'); end if; end $$;
create or replace function private.staff_name() returns text
language sql stable security definer set search_path = '' as $$
  select display_name from public.admin_roles where user_id = auth.uid() $$;
create or replace function private.audit(p_action text, p_type text, p_target text, p_details jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  insert into public.admin_audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
  values (auth.uid(), coalesce(private.staff_name(), 'System'), coalesce(private.staff_role(), 'system'), p_action, p_type, p_target, coalesce(p_details, '{}')) $$;

-- ── Country ──
-- Supabase's API is served through Cloudflare, which writes the visitor's country in
-- the cf-ipcountry request header. The browser never supplies this value.
create or replace function private.request_country() returns text
language sql stable set search_path = '' as $$
  select upper(coalesce(nullif(nullif(current_setting('request.headers', true), '')::json ->> 'cf-ipcountry', ''), 'XX')) $$;
create or replace function private.country_blocked() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.flag('country_blocking_enabled') and private.staff_role() is null and (
    exists (select 1 from public.country_blocks where country_code = private.request_country())
    or (private.request_country() in ('XX', 'T1') and private.flag('block_unknown_country'))) $$;

-- ── People ──
create or replace function private.is_active(p public.profiles) returns boolean
language sql stable set search_path = '' as $$
  select p.status = 'active' or (p.status = 'suspended' and p.suspended_until is not null and p.suspended_until <= now()) $$;
create or replace function private.am_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select private.is_active(p) from public.profiles p where p.id = auth.uid()), false) $$;

-- Stops one guest from filling the photo bucket.
create or replace function private.has_photo_slot() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select count(*) from storage.objects where bucket_id = 'avatars' and name like auth.uid()::text || '/%') < 5 $$;

create or replace function private.require_user(p_onboarded boolean default true) returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare me public.profiles;
begin
  if auth.uid() is null then perform private.fail('NOT_AUTHENTICATED'); end if;
  select * into me from public.profiles where id = auth.uid();
  if not found then perform private.fail('NO_PROFILE'); end if;
  if private.country_blocked() then perform private.fail('COUNTRY_BLOCKED'); end if;
  if not private.is_active(me) then perform private.fail(case me.status when 'banned' then 'ACCOUNT_BANNED' else 'ACCOUNT_SUSPENDED' end); end if;
  if private.flag('maintenance_mode') then perform private.fail('MAINTENANCE'); end if;
  if p_onboarded and not me.onboarded then perform private.fail('PROFILE_INCOMPLETE'); end if;
  return me;
end $$;

create or replace function private.public_profile(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('id', p.id, 'display_name', p.display_name, 'gender', g.label, 'age', p.age,
      'bio', p.bio, 'avatar_path', p.avatar_path,
      'online', coalesce(s.last_seen_at > now() - interval '75 seconds', false))
    from public.profiles p
    left join public.gender_options g on g.code = p.gender
    left join public.user_presence s on s.user_id = p.id
    where p.id = p_id), jsonb_build_object('id', null, 'display_name', 'Deleted user', 'online', false)) $$;

-- ── Realtime ──
create or replace function private.push(p_user uuid, p_event text, p_payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_user is not null then perform realtime.send(p_payload, p_event, 'user:' || p_user::text, true); end if;
end $$;
create or replace function private.notify(p_user uuid, p_kind text, p_title text, p_body text, p_link text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, kind, title, body, link) values (p_user, p_kind, p_title, p_body, p_link);
  perform private.push(p_user, 'notification', jsonb_build_object('title', p_title, 'body', p_body, 'link', p_link));
end $$;

-- ── Sessions ──
create or replace function private.end_session(p_session uuid, p_reason text, p_by uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.video_sessions;
begin
  update public.video_sessions set status = 'ended', ended_at = now(), end_reason = p_reason, ended_by = p_by
  where id = p_session and status <> 'ended' returning * into s;
  if not found then return; end if;
  delete from public.active_session_members where session_id = p_session;
  perform private.push(s.user_a, 'session_ended', jsonb_build_object('session_id', s.id, 'reason', p_reason, 'mine', s.user_a is not distinct from p_by));
  perform private.push(s.user_b, 'session_ended', jsonb_build_object('session_id', s.id, 'reason', p_reason, 'mine', s.user_b is not distinct from p_by));
end $$;
create or replace function private.end_my_session(p_user uuid, p_reason text, p_by uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  delete from public.video_queue where user_id = p_user;
  select session_id into v from public.active_session_members where user_id = p_user;
  if v is not null then perform private.end_session(v, p_reason, p_by); end if;
end $$;

-- Ends sessions whose browser vanished and empties stale queue rows.
create or replace function private.sweep() returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  delete from public.video_queue where last_ping_at < now() - interval '30 seconds';
  for r in
    select s.id from public.video_sessions s
    where s.status <> 'ended' and (
      (select count(*) from public.active_session_members m where m.session_id = s.id and m.last_ping_at > now() - interval '90 seconds') < 2)
      and s.created_at < now() - interval '5 seconds'
    limit 50 for update skip locked
  loop perform private.end_session(r.id, 'timeout', null); end loop;
end $$;

create or replace function private.ice_config() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('servers', private.setting('ice_servers'), 'edge', private.flag('turn_edge_function'), 'relay_only', private.flag('relay_only')) $$;
create or replace function private.session_payload(p_session uuid, p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'mode', s.mode, 'conversation_id', s.conversation_id,
    'caller', s.user_a = p_user,
    'peer', private.public_profile(case when s.user_a = p_user then s.user_b else s.user_a end),
    'ice', private.ice_config())
  from public.video_sessions s where s.id = p_session $$;

-- The one place where two people are paired. Callers hold the matching lock.
create or replace function private.try_match(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  q public.video_queue; c public.video_queue; v_conv uuid; v_session uuid;
  v_priority int := private.num('priority_wait_seconds');
  v_opposite boolean := private.flag('prefer_opposite_gender');
  v_cooldown interval := make_interval(mins => private.num('skip_cooldown_minutes'));
begin
  select * into q from public.video_queue where user_id = p_user;
  if not found then return jsonb_build_object('state', 'idle'); end if;

  select w.* into c
  from public.video_queue w
  join public.profiles p on p.id = w.user_id
  join public.gender_options g on g.code = w.gender
  where w.mode = q.mode and w.user_id <> q.user_id
    and w.last_ping_at > now() - interval '20 seconds'
    and p.onboarded and private.is_active(p) and g.enabled and g.queue_enabled
    and (q.seeking = 'any' or q.seeking = w.gender)
    and (w.seeking = 'any' or w.seeking = q.gender)
    and not exists (select 1 from public.active_session_members m where m.user_id = w.user_id)
    and not exists (select 1 from public.blocks b where (b.blocker_id = q.user_id and b.blocked_id = w.user_id)
                                                    or (b.blocker_id = w.user_id and b.blocked_id = q.user_id))
    and not exists (select 1 from public.video_sessions s
      where least(s.user_a, s.user_b) = least(q.user_id, w.user_id) and greatest(s.user_a, s.user_b) = greatest(q.user_id, w.user_id)
        and s.end_reason = 'skip' and s.ended_at > now() - v_cooldown)
  order by
    (v_priority > 0 and w.joined_at < now() - make_interval(secs => v_priority)) desc,
    (v_opposite and w.gender <> q.gender) desc,
    random()
  limit 1;
  if not found then return jsonb_build_object('state', 'searching'); end if;

  insert into public.conversations default values returning id into v_conv;
  insert into public.conversation_members (conversation_id, user_id) values (v_conv, q.user_id), (v_conv, c.user_id);
  insert into public.video_sessions (mode, conversation_id, user_a, user_b, status, connected_at)
    values (q.mode, v_conv, q.user_id, c.user_id,
            case q.mode when 'text' then 'connected' else 'connecting' end, case q.mode when 'text' then now() end)
    returning id into v_session;
  insert into public.active_session_members (user_id, session_id, client_id) values (q.user_id, v_session, q.client_id), (c.user_id, v_session, c.client_id);
  delete from public.video_queue where user_id in (q.user_id, c.user_id);
  perform private.push(c.user_id, 'matched', jsonb_build_object('client_id', c.client_id));
  return jsonb_build_object('state', 'matched', 'session', private.session_payload(v_session, p_user));
end $$;

-- ── Moderation ──
create or replace function private.apply_status(p_target uuid, p_status text, p_reason text, p_until timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set status = p_status, status_reason = nullif(p_reason, ''), suspended_until = p_until, updated_at = now() where id = p_target;
  if p_status <> 'active' then perform private.end_my_session(p_target, 'moderation', null); end if;
  perform private.notify(p_target, 'account',
    case p_status when 'active' then 'Your account is active again' when 'banned' then 'Your account has been banned' else 'Your account has been suspended' end,
    coalesce(p_reason, ''), '/support/');
  perform private.push(p_target, 'account', jsonb_build_object('status', p_status));
end $$;

create or replace function private.peer_of(p_conversation uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  if not exists (select 1 from public.conversation_members where conversation_id = p_conversation and user_id = auth.uid()) then
    perform private.fail('NOT_FOUND'); end if;
  select user_id into v from public.conversation_members where conversation_id = p_conversation and user_id <> auth.uid();
  return v;
end $$;

create or replace function private.clean_text(p text) returns text
language sql immutable set search_path = '' as $$
  -- Drops control characters and invisible direction marks, which can disguise text.
  select btrim(regexp_replace(coalesce(p, ''), '[\u0001-\u0008\u000B-\u001F\u007F-\u009F\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]', '', 'g')) $$;

-- ═════════════════════════ Public site ═════════════════════════

-- First call of every page. Works without an account.
create or replace function public.bootstrap() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if private.country_blocked() then
    insert into public.country_block_attempts as a (country_code, attempts) values (left(private.request_country(), 2), 1)
    on conflict (country_code, day) do update set attempts = a.attempts + 1, last_at = now();
    return jsonb_build_object('blocked', true);
  end if;
  return jsonb_build_object('blocked', false,
    'settings', (select jsonb_object_agg(key, value) from public.platform_settings where is_public),
    'genders', (select jsonb_agg(jsonb_build_object('code', code, 'label', label, 'queue', queue_enabled, 'seek', seek_enabled) order by sort_order, code)
                from public.gender_options where enabled),
    'brand', (select jsonb_object_agg(split_part(name, '.', 1), extract(epoch from updated_at)::bigint) from storage.objects where bucket_id = 'branding'),
    'online', case when private.flag('show_online_count') then
      (select count(*) from public.user_presence where last_seen_at > now() - interval '75 seconds') end);
end $$;

create or replace function private.badges(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'support', (select count(*) from public.support_conversations c join public.support_messages m on m.conversation_id = c.id
                where c.user_id = p_user and m.sender_kind <> 'user' and m.created_at > c.user_last_read_at),
    'notifications', (select count(*) from public.notifications where user_id = p_user and read_at is null),
    'invite', (select jsonb_build_object('id', id, 'subject', subject, 'message', message) from public.support_requests
               where user_id = p_user and origin = 'admin' and status = 'pending'),
    'support_video', (select id from public.support_conversations where user_id = p_user and status = 'active' and video_status = 'invited' limit 1)) $$;

create or replace function private.touch(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.user_presence (user_id, country) values (p_user, left(private.request_country(), 2))
  on conflict (user_id) do update set last_seen_at = now(), country = excluded.country $$;

-- Creates or restores the caller's profile.
create or replace function public.enter() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.profiles;
begin
  if auth.uid() is null then perform private.fail('NOT_AUTHENTICATED'); end if;
  if private.staff_role() is not null then perform private.fail('STAFF_ACCOUNT'); end if;
  if private.country_blocked() then perform private.fail('COUNTRY_BLOCKED'); end if;
  insert into public.profiles (id, display_name, is_guest)
    values (auth.uid(), 'Guest ' || upper(substr(md5(gen_random_uuid()::text), 1, 5)), coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false))
    on conflict (id) do nothing;
  update public.profiles set status = 'active', status_reason = null, suspended_until = null
    where id = auth.uid() and status = 'suspended' and suspended_until <= now();
  select * into me from public.profiles where id = auth.uid();
  insert into public.user_preferences (user_id) values (me.id) on conflict do nothing;
  perform private.touch(me.id);
  return jsonb_build_object('profile', to_jsonb(me),
    'seeking', (select seeking from public.user_preferences where user_id = me.id), 'badges', private.badges(me.id));
end $$;

create or replace function public.heartbeat() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid()) then perform private.fail('NO_PROFILE'); end if;
  perform private.touch(auth.uid());
  return private.badges(auth.uid());
end $$;

create or replace function public.update_profile(p_name text, p_gender text, p_age int, p_bio text, p_adult boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.profiles; v_name text := private.clean_text(p_name); v_bio text := private.clean_text(p_bio); v_hours int := private.num('gender_change_cooldown_hours');
begin
  me := private.require_user(false);
  perform private.rate_limit('profile', 20, 600);
  if p_age is null or p_age < 0 or p_age > 99 then perform private.fail('INVALID_AGE'); end if;
  if p_age < 18 then
    -- Returned, not raised: raising would undo the suspension.
    perform private.apply_status(me.id, 'suspended', 'DualStrangers is for adults only. Your account was closed because the age you entered is under 18.', null);
    perform private.audit('auto.underage', 'user', me.id::text, '{}');
    return jsonb_build_object('underage', true);
  end if;
  if char_length(v_name) not between 2 and 24 or v_name ~ '[\n\r\t]' then perform private.fail('INVALID_NAME'); end if;
  if v_name ~* '(admin|moderat|official|support|staff|dual\s*strangers)' then perform private.fail('RESERVED_NAME'); end if;
  if char_length(v_bio) > 160 then perform private.fail('INVALID_BIO'); end if;
  if v_name ~* '(https?:|www\.)' or v_bio ~* '(https?:|www\.)' then perform private.fail('NO_LINKS'); end if;
  if not exists (select 1 from public.gender_options where code = p_gender and enabled) then perform private.fail('INVALID_GENDER'); end if;
  if me.adult_confirmed_at is null and p_adult is not true then perform private.fail('ADULT_REQUIRED'); end if;
  if me.gender is not null and me.gender <> p_gender then
    if exists (select 1 from public.active_session_members where user_id = me.id) or exists (select 1 from public.video_queue where user_id = me.id) then
      perform private.fail('IN_SESSION'); end if;
    if me.gender_changed_at > now() - make_interval(hours => v_hours) then perform private.fail('GENDER_COOLDOWN'); end if;
  end if;
  update public.profiles set display_name = v_name, bio = v_bio, age = p_age, gender = p_gender, onboarded = true,
    gender_changed_at = case when me.gender is distinct from p_gender then now() else gender_changed_at end,
    adult_confirmed_at = coalesce(adult_confirmed_at, now()), updated_at = now()
  where id = me.id returning * into me;
  return jsonb_build_object('profile', to_jsonb(me));
end $$;

create or replace function public.set_avatar(p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.profiles;
begin
  me := private.require_user(false);
  perform private.rate_limit('avatar', 10, 600);
  if p_path is not null and (p_path !~ ('^' || me.id::text || '/[a-z0-9-]{8,40}\.(jpg|webp)$')
     or not exists (select 1 from storage.objects where bucket_id = 'avatars' and name = p_path)) then perform private.fail('INVALID_AVATAR'); end if;
  update public.profiles set avatar_path = p_path, updated_at = now() where id = me.id;
end $$;

-- Uploaded files are removed by the browser through the Storage API first.
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then perform private.fail('NOT_AUTHENTICATED'); end if;
  if exists (select 1 from public.admin_roles where user_id = auth.uid()) then perform private.fail('STAFF_ACCOUNT'); end if;
  perform private.end_my_session(auth.uid(), 'end', auth.uid());
  delete from private.rate_limits where user_id = auth.uid();
  delete from auth.users where id = auth.uid();
end $$;

-- ── Matching ──
create or replace function public.start_search(p_mode text, p_seeking text, p_client uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.profiles;
begin
  me := private.require_user();
  perform private.rate_limit('search', 40, 60);
  if p_client is null or p_mode is null or p_mode not in ('video', 'text') then perform private.fail('INVALID_REQUEST'); end if;
  if not private.flag(p_mode || '_enabled') then perform private.fail('MODE_DISABLED'); end if;
  if not exists (select 1 from public.gender_options where code = me.gender and enabled and queue_enabled) then perform private.fail('GENDER_PAUSED'); end if;
  if p_seeking = 'any' then
    if not private.flag('any_matching_enabled') then perform private.fail('SEEK_DISABLED'); end if;
  elsif p_seeking is null or not exists (select 1 from public.gender_options where code = p_seeking and enabled and seek_enabled) then
    perform private.fail('SEEK_DISABLED');
  end if;
  insert into public.user_preferences (user_id, seeking) values (me.id, p_seeking)
    on conflict (user_id) do update set seeking = excluded.seeking, updated_at = now();
  perform private.touch(me.id);
  perform pg_advisory_xact_lock(735501);
  perform private.sweep();
  perform private.end_my_session(me.id, 'end', me.id);
  insert into public.video_queue (user_id, mode, gender, seeking, client_id) values (me.id, p_mode, me.gender, p_seeking, p_client);
  return private.try_match(me.id);
end $$;

create or replace function public.poll_search(p_client uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.profiles; q public.video_queue; v_session uuid;
begin
  me := private.require_user();
  perform private.rate_limit('poll', 60, 60);
  perform pg_advisory_xact_lock(735501);
  select session_id into v_session from public.active_session_members where user_id = me.id and client_id = p_client;
  if v_session is not null then return jsonb_build_object('state', 'matched', 'session', private.session_payload(v_session, me.id)); end if;
  update public.video_queue set last_ping_at = now() where user_id = me.id and client_id = p_client returning * into q;
  if not found then
    return jsonb_build_object('state', case when exists (select 1 from public.video_queue where user_id = me.id)
      or exists (select 1 from public.active_session_members where user_id = me.id) then 'replaced' else 'idle' end);
  end if;
  if not exists (select 1 from public.gender_options where code = q.gender and enabled and queue_enabled) then
    delete from public.video_queue where user_id = me.id;
    return jsonb_build_object('state', 'paused');
  end if;
  return private.try_match(me.id);
end $$;

create or replace function public.stop_search(p_client uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.video_queue where user_id = auth.uid() and client_id = p_client $$;

create or replace function public.leave_session(p_session uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.active_session_members where user_id = auth.uid() and session_id = p_session) then
    perform private.end_session(p_session, case when p_reason in ('skip', 'end', 'failed') then p_reason else 'end' end, auth.uid());
  end if;
end $$;

create or replace function public.session_ping(p_session uuid, p_connected boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update public.active_session_members set last_ping_at = now() where user_id = auth.uid() and session_id = p_session;
  if not found then return jsonb_build_object('active', false); end if;
  if p_connected then
    update public.video_sessions set status = 'connected', connected_at = coalesce(connected_at, now()) where id = p_session and status = 'connecting';
  end if;
  return jsonb_build_object('active', true);
end $$;

-- ── Block and report ──
create or replace function private.block(p_peer uuid, p_conversation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  insert into public.blocks (blocker_id, blocked_id) values (auth.uid(), p_peer) on conflict do nothing;
  select a.session_id into v from public.active_session_members a join public.active_session_members b on b.session_id = a.session_id
    where a.user_id = auth.uid() and b.user_id = p_peer;
  if v is not null then perform private.end_session(v, 'skip', auth.uid()); end if;
end $$;
create or replace function public.block_peer(p_conversation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_peer uuid := private.peer_of(p_conversation);
begin if v_peer is not null then perform private.block(v_peer, p_conversation); end if; end $$;
create or replace function public.unblock(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.blocks where blocker_id = auth.uid() and blocked_id = p_user $$;
create or replace function public.list_blocks() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.blocked_id, 'display_name', p.display_name, 'created_at', b.created_at) order by b.created_at desc), '[]')
  from public.blocks b join public.profiles p on p.id = b.blocked_id where b.blocker_id = auth.uid() $$;

-- p_messages: the chat lives only in the two browsers, so the reporter sends their own copy.
-- Staff are told that it cannot be verified.
create or replace function public.report_peer(p_conversation uuid, p_category text, p_details text, p_messages jsonb, p_block boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_peer uuid := private.peer_of(p_conversation); v_me text; v_them text; v_evidence jsonb; v_max int := private.num('auto_suspend_reports');
begin
  if v_peer is null then perform private.fail('NOT_FOUND'); end if;
  perform private.rate_limit('report', 10, 3600);
  select display_name into v_me from public.profiles where id = auth.uid();
  select display_name into v_them from public.profiles where id = v_peer;
  if jsonb_typeof(p_messages) = 'array' then
    if length(p_messages::text) > 250000 then perform private.fail('INVALID_REQUEST'); end if;
    select jsonb_agg(jsonb_build_object('from', case when m ->> 'mine' = 'true' then 'reporter' else 'reported' end,
        'body', left(private.clean_text(m ->> 'body'), 1000), 'at', left(m ->> 'at', 30)) order by n) into v_evidence
    from (select m, n from jsonb_array_elements(p_messages) with ordinality x (m, n) where jsonb_typeof(m) = 'object' order by n desc limit 100) t;
  end if;
  insert into public.reports (reporter_id, reported_id, reporter_name, reported_name, conversation_id, session_mode, category, details, evidence)
  values (auth.uid(), v_peer, v_me, v_them, p_conversation,
    (select mode from public.video_sessions where conversation_id = p_conversation limit 1), p_category, private.clean_text(p_details), v_evidence);
  if p_block then perform private.block(v_peer, p_conversation); end if;
  if v_max > 0 and (select count(distinct reporter_id) from public.reports where reported_id = v_peer and created_at > now() - interval '24 hours' and status <> 'dismissed') >= v_max
     and exists (select 1 from public.profiles p where p.id = v_peer and private.is_active(p)) then
    perform private.apply_status(v_peer, 'suspended', 'Several people reported this account. It is paused while our team reviews it.', now() + make_interval(hours => private.num('auto_suspend_hours')));
    perform private.audit('auto.suspend', 'user', v_peer::text, jsonb_build_object('reports', v_max));
  end if;
end $$;

create or replace function public.read_notifications() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  select coalesce(jsonb_agg(to_jsonb(n) order by n.id desc), '[]') into v from (select * from public.notifications where user_id = auth.uid() order by id desc limit 20) n;
  update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null;
  return v;
end $$;

-- ── Official support: visitor side ──
create or replace function private.support_say(p_conv uuid, p_kind text, p_name text, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid; m public.support_messages;
begin
  insert into public.support_messages (conversation_id, sender_kind, sender_id, sender_name, body)
    values (p_conv, p_kind, case when p_kind <> 'system' then auth.uid() end, p_name, p_body) returning * into m;
  update public.support_conversations set last_message_at = m.created_at where id = p_conv returning user_id into v_user;
  perform private.push(v_user, 'support', to_jsonb(m) - 'sender_id');
end $$;

create or replace function public.support_ask(p_subject text, p_message text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_subject text := private.clean_text(p_subject); v_message text := private.clean_text(p_message);
begin
  -- Deliberately open to suspended and banned people, so they can appeal.
  if not exists (select 1 from public.profiles where id = auth.uid()) then perform private.fail('NO_PROFILE'); end if;
  if not private.flag('support_enabled') then perform private.fail('SUPPORT_CLOSED'); end if;
  perform private.rate_limit('support', 5, 3600);
  if char_length(v_subject) not between 3 and 80 or char_length(v_message) not between 1 and 1000 then perform private.fail('INVALID_MESSAGE'); end if;
  if exists (select 1 from public.support_requests where user_id = auth.uid() and origin = 'user' and status = 'pending')
    or exists (select 1 from public.support_conversations where user_id = auth.uid() and status = 'active') then perform private.fail('SUPPORT_OPEN'); end if;
  insert into public.support_requests (user_id, origin, subject, message) values (auth.uid(), 'user', v_subject, v_message);
end $$;

create or replace function private.support_open(r public.support_requests, p_admin uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; v_admin text; v_user text;
begin
  select display_name into v_admin from public.admin_roles where user_id = p_admin;
  if v_admin is null then perform private.fail('NOT_FOUND'); end if;
  select display_name into v_user from public.profiles where id = r.user_id;
  insert into public.support_conversations (request_id, user_id, admin_id, admin_name) values (r.id, r.user_id, p_admin, v_admin) returning id into v;
  insert into public.support_messages (conversation_id, sender_kind, sender_id, sender_name, body, created_at)
    values (v, case r.origin when 'user' then 'user' else 'admin' end, case r.origin when 'user' then r.user_id else p_admin end,
            case r.origin when 'user' then v_user else v_admin end, r.message, r.created_at);
  perform private.support_say(v, 'system', 'DualStrangers', 'Official support: ' || v_admin || ' from the DualStrangers team has joined this conversation.');
  return v;
end $$;

create or replace function public.support_respond(p_request uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.support_requests; v uuid;
begin
  update public.support_requests set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now()
    where id = p_request and user_id = auth.uid() and origin = 'admin' and status = 'pending' returning * into r;
  if not found then perform private.fail('NOT_FOUND'); end if;
  if p_accept then v := private.support_open(r, r.admin_id); end if;
  return jsonb_build_object('conversation_id', v);
end $$;
create or replace function public.support_cancel(p_request uuid) returns void
language sql security definer set search_path = '' as $$
  update public.support_requests set status = 'cancelled', responded_at = now() where id = p_request and user_id = auth.uid() and origin = 'user' and status = 'pending' $$;

create or replace function public.support_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'pending', (select to_jsonb(r) - 'admin_id' from public.support_requests r where user_id = auth.uid() and origin = 'user' and status = 'pending'),
    'conversations', (select coalesce(jsonb_agg((to_jsonb(c) - 'admin_id') || jsonb_build_object('subject', r.subject,
        'unread', (select count(*) from public.support_messages m where m.conversation_id = c.id and m.sender_kind <> 'user' and m.created_at > c.user_last_read_at))
        order by c.last_message_at desc), '[]')
      from public.support_conversations c join public.support_requests r on r.id = c.request_id where c.user_id = auth.uid())) $$;

-- Returns 'user' or 'admin' for the caller, or fails.
create or replace function private.support_side(p_conv uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare c public.support_conversations;
begin
  select * into c from public.support_conversations where id = p_conv;
  if c.user_id = auth.uid() then return 'user'; end if;
  if c.id is not null and private.has_perm('support.handle') then return 'admin'; end if;
  perform private.fail('NOT_FOUND');
end $$;

-- Shared by both sides; the sender's identity is worked out here, never sent by the browser.
create or replace function public.support_messages_list(p_conv uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_side text := private.support_side(p_conv);
begin
  if v_side = 'user' then update public.support_conversations set user_last_read_at = now() where id = p_conv;
  else update public.support_conversations set admin_last_read_at = now() where id = p_conv; end if;
  return (select coalesce(jsonb_agg(to_jsonb(m) - 'sender_id' order by m.id), '[]') from public.support_messages m where m.conversation_id = p_conv);
end $$;

create or replace function public.support_send(p_conv uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_side text := private.support_side(p_conv); c public.support_conversations; v_body text := private.clean_text(p_body); v_name text;
begin
  perform private.rate_limit('support_message', 20, 30);
  select * into c from public.support_conversations where id = p_conv for update;
  if c.status <> 'active' then perform private.fail('CHAT_CLOSED'); end if;
  if char_length(v_body) not between 1 and 1000 then perform private.fail('INVALID_MESSAGE'); end if;
  if v_side = 'admin' then
    if c.admin_id is distinct from auth.uid() then perform private.fail('JOIN_FIRST'); end if;
    v_name := private.staff_name();
    update public.support_conversations set admin_last_read_at = now() where id = p_conv;
  else
    select display_name into v_name from public.profiles where id = auth.uid();
    update public.support_conversations set user_last_read_at = now() where id = p_conv;
  end if;
  perform private.support_say(p_conv, v_side, v_name, v_body);
end $$;

-- Staff can only invite; the camera starts only after the visitor accepts.
create or replace function public.support_video(p_conv uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_side text := private.support_side(p_conv); c public.support_conversations;
begin
  select * into c from public.support_conversations where id = p_conv for update;
  if c.status <> 'active' then perform private.fail('CHAT_CLOSED'); end if;
  if v_side = 'admin' and c.admin_id is distinct from auth.uid() then perform private.fail('JOIN_FIRST'); end if;
  if p_action = 'invite' and v_side = 'admin' and c.video_status = 'none' then
    perform private.rate_limit('support_video', 10, 600);
    update public.support_conversations set video_status = 'invited' where id = p_conv;
    perform private.support_say(p_conv, 'system', 'DualStrangers', c.admin_name || ' invited you to an official video support call. Your camera stays off unless you accept.');
    perform private.audit('support.video_invite', 'support', p_conv::text, jsonb_build_object('user', c.user_id));
  elsif p_action = 'accept' and v_side = 'user' and c.video_status = 'invited' then
    if exists (select 1 from public.active_session_members where user_id = auth.uid()) or exists (select 1 from public.video_queue where user_id = auth.uid()) then
      perform private.fail('IN_SESSION'); end if;
    update public.support_conversations set video_status = 'accepted' where id = p_conv;
    perform private.support_say(p_conv, 'system', 'DualStrangers', 'Video support accepted. The call is not recorded.');
  elsif p_action = 'decline' and v_side = 'user' and c.video_status = 'invited' then
    update public.support_conversations set video_status = 'none' where id = p_conv;
    perform private.support_say(p_conv, 'system', 'DualStrangers', 'Video support declined.');
  elsif p_action = 'end' and c.video_status <> 'none' then
    update public.support_conversations set video_status = 'none' where id = p_conv;
    perform private.support_say(p_conv, 'system', 'DualStrangers', 'Video support ended.');
  else perform private.fail('INVALID_REQUEST'); end if;
end $$;
create or replace function public.support_ice(p_conv uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin perform private.support_side(p_conv); return private.ice_config(); end $$;

create or replace function public.support_close(p_conv uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_side text := private.support_side(p_conv); v_name text;
begin
  update public.support_conversations set status = 'closed', video_status = 'none', closed_at = now() where id = p_conv and status = 'active';
  if not found then return; end if;
  v_name := case v_side when 'admin' then private.staff_name() else (select display_name from public.profiles where id = auth.uid()) end;
  perform private.support_say(p_conv, 'system', 'DualStrangers', v_name || ' ended this support conversation.');
  if v_side = 'admin' then perform private.audit('support.close', 'support', p_conv::text); end if;
end $$;

-- Used by the turn-credentials Edge Function: is the caller in a call right now?
create or replace function public.may_use_turn() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.active_session_members a join public.video_sessions s on s.id = a.session_id where a.user_id = auth.uid() and s.mode = 'video')
      or exists (select 1 from public.support_conversations where auth.uid() in (user_id, admin_id) and status = 'active' and video_status = 'accepted') $$;

-- ═════════════════════════ Admin console ═════════════════════════

create or replace function public.admin_me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.user_id, 'role', r.role, 'display_name', r.display_name, 'country', private.request_country(),
    'permissions', case when r.role = 'owner' then
      '["live.view","users.view","users.moderate","users.ban","reports.manage","support.handle","matching.manage","countries.manage","settings.manage","staff.assign","audit.view","owner"]'::jsonb
      else (select coalesce(jsonb_agg(permission), '[]') from public.admin_role_permissions where role = r.role) end)
  from public.admin_roles r where r.user_id = auth.uid() and private.staff_role() is not null $$;

-- Totals per country. No function returns the country of a single person.
create or replace function private.live_countries() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x.online desc, x.country), '[]') from (
    select coalesce(p.country, 'XX') as country, count(*) as online,
      count(*) filter (where s.mode = 'video') as video, count(*) filter (where s.mode = 'text') as text, count(q.user_id) as waiting
    from public.user_presence p
    left join public.active_session_members m on m.user_id = p.user_id
    left join public.video_sessions s on s.id = m.session_id
    left join public.video_queue q on q.user_id = p.user_id
    where p.last_seen_at > now() - interval '75 seconds' group by 1) x $$;

create or replace function public.admin_stats() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('live.view');
  perform private.sweep();
  return jsonb_build_object(
    'guests', (select count(*) from public.profiles where is_guest),
    'online', (select count(*) from public.user_presence where last_seen_at > now() - interval '75 seconds'),
    'video_live', (select count(*) from public.video_sessions where status <> 'ended' and mode = 'video'),
    'text_live', (select count(*) from public.video_sessions where status <> 'ended' and mode = 'text'),
    'waiting', (select count(*) from public.video_queue),
    'video_total', (select count(*) from public.video_sessions where mode = 'video'),
    'text_total', (select count(*) from public.video_sessions where mode = 'text'),
    'video_people', (select count(*) from public.active_session_members m join public.video_sessions s on s.id = m.session_id where s.mode = 'video'),
    'text_people', (select count(*) from public.active_session_members m join public.video_sessions s on s.id = m.session_id where s.mode = 'text'),
    'live_countries', private.live_countries(),
    'reports', (select count(*) from public.reports),
    'reports_open', (select count(*) from public.reports where status in ('open', 'reviewing')),
    'banned', (select count(*) from public.profiles where status = 'banned'),
    'suspended', (select count(*) from public.profiles p where status = 'suspended' and not private.is_active(p)),
    'support_pending', (select count(*) from public.support_requests where status = 'pending' and origin = 'user'),
    'countries', (select count(*) from public.country_blocks),
    'country_enforced', private.flag('country_blocking_enabled'),
    'country_attempts', (select coalesce(sum(attempts), 0) from public.country_block_attempts),
    'genders', (select jsonb_agg(jsonb_build_object('label', g.label, 'code', g.code,
        'total', (select count(*) from public.profiles p where p.gender = g.code),
        'online', (select count(*) from public.profiles p join public.user_presence s on s.user_id = p.id where p.gender = g.code and s.last_seen_at > now() - interval '75 seconds'),
        'waiting', (select count(*) from public.video_queue q where q.gender = g.code)) order by g.sort_order, g.code) from public.gender_options g),
    'unset', (select count(*) from public.profiles where gender is null),
    'days', (select jsonb_agg(jsonb_build_object('day', d::date,
        'video', (select count(*) from public.video_sessions s where s.mode = 'video' and s.created_at >= d and s.created_at < d + interval '1 day'),
        'text', (select count(*) from public.video_sessions s where s.mode = 'text' and s.created_at >= d and s.created_at < d + interval '1 day')) order by d)
      from generate_series(date_trunc('day', now()) - interval '13 days', date_trunc('day', now()), interval '1 day') d));
end $$;

create or replace function public.admin_live() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('live.view');
  perform private.sweep();
  return jsonb_build_object(
    'online', (select coalesce(jsonb_agg(x), '[]') from (
      select p.id, p.display_name, g.label as gender, p.gender as gender_code, coalesce(q.seeking, up.seeking) as seeking, p.status, s.last_seen_at,
        case when a.session_id is not null then 'in_session' when q.user_id is not null then 'waiting' else 'idle' end as activity,
        (select count(*) from public.reports r where r.reported_id = p.id and r.status in ('open', 'reviewing')) as reports,
        (select r.status from public.support_requests r where r.user_id = p.id and r.status = 'pending' limit 1) as support_pending,
        exists (select 1 from public.support_conversations c where c.user_id = p.id and c.status = 'active') as support_active
      from public.user_presence s join public.profiles p on p.id = s.user_id
      left join public.gender_options g on g.code = p.gender
      left join public.user_preferences up on up.user_id = p.id
      left join public.video_queue q on q.user_id = p.id
      left join public.active_session_members a on a.user_id = p.id
      where s.last_seen_at > now() - interval '75 seconds' order by s.last_seen_at desc limit 300) x),
    'queue', (select coalesce(jsonb_agg(x), '[]') from (
      select q.user_id as id, p.display_name, q.gender, q.seeking, q.mode, q.joined_at from public.video_queue q join public.profiles p on p.id = q.user_id order by q.joined_at limit 200) x),
    'sessions', (select coalesce(jsonb_agg(x), '[]') from (
      select s.id, s.mode, s.status, s.created_at, s.connected_at, s.user_a, s.user_b,
        a.display_name as name_a, b.display_name as name_b, a.gender as gender_a, b.gender as gender_b,
        (select count(*) from public.reports r where r.reported_id in (s.user_a, s.user_b) and r.status in ('open', 'reviewing')) as reports
      from public.video_sessions s left join public.profiles a on a.id = s.user_a left join public.profiles b on b.id = s.user_b
      where s.status <> 'ended' order by s.created_at desc limit 200) x));
end $$;

create or replace function public.admin_users(p_search text, p_filter text, p_gender text, p_offset int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v text := lower(replace(replace(replace(btrim(coalesce(p_search, '')), '\', '\\'), '%', '\%'), '_', '\_')); v_rows jsonb;
begin
  perform private.require_perm('users.view');
  select coalesce(jsonb_agg(x), '[]') into v_rows from (
    select p.id, p.display_name, p.gender, p.age, p.avatar_path, p.is_guest, p.onboarded, p.created_at, p.suspended_until,
      case when private.is_active(p) then 'active' else p.status end as status,
      s.last_seen_at, coalesce(s.last_seen_at > now() - interval '75 seconds', false) as online,
      (select count(*) from public.reports r where r.reported_id = p.id) as reports
    from public.profiles p left join public.user_presence s on s.user_id = p.id
    where (v = '' or p.id::text like v || '%' or lower(p.display_name) like '%' || v || '%')
      and (p_gender is null or p.gender = p_gender)
      and case p_filter when 'online' then s.last_seen_at > now() - interval '75 seconds' when 'banned' then p.status = 'banned'
            when 'suspended' then p.status = 'suspended' and not private.is_active(p)
            when 'reported' then exists (select 1 from public.reports r where r.reported_id = p.id) else true end
    order by p.created_at desc limit 51 offset greatest(coalesce(p_offset, 0), 0)) x;
  return v_rows;
end $$;

create or replace function public.admin_user(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('users.view');
  return (select jsonb_build_object('profile', to_jsonb(p), 'active', private.is_active(p), 'last_seen_at', s.last_seen_at,
      'online', coalesce(s.last_seen_at > now() - interval '75 seconds', false),
      'sessions', (select count(*) from public.video_sessions v where v.user_a = p.id or v.user_b = p.id),
      'blocked_by', (select count(*) from public.blocks b where b.blocked_id = p.id),
      'reports', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'category', r.category, 'status', r.status, 'created_at', r.created_at) order by r.id desc), '[]')
                  from public.reports r where r.reported_id = p.id),
      'history', case when private.has_perm('users.moderate') then (select coalesce(jsonb_agg(jsonb_build_object('action', l.action, 'actor', l.actor_name, 'details', l.details, 'at', l.created_at) order by l.id desc), '[]')
                  from public.admin_audit_logs l where l.target_id = p.id::text) else '[]' end)
    from public.profiles p left join public.user_presence s on s.user_id = p.id where p.id = p_user);
end $$;

create or replace function public.admin_set_user_status(p_user uuid, p_status text, p_reason text, p_hours int default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_old text; v_reason text := private.clean_text(p_reason);
begin
  if p_status is null or p_status not in ('active', 'suspended', 'banned') then perform private.fail('INVALID_REQUEST'); end if;
  select status into v_old from public.profiles where id = p_user for update;
  if not found then perform private.fail('NOT_FOUND'); end if;
  perform private.require_perm(case when p_status = 'banned' or v_old = 'banned' then 'users.ban' else 'users.moderate' end);
  if p_status <> 'active' and char_length(v_reason) < 3 then perform private.fail('REASON_REQUIRED'); end if;
  if p_hours is not null and p_hours not between 1 and 8760 then perform private.fail('INVALID_REQUEST'); end if;
  perform private.apply_status(p_user, p_status, left(v_reason, 300), case when p_status = 'suspended' and p_hours is not null then now() + make_interval(hours => p_hours) end);
  perform private.audit('user.' || case p_status when 'active' then case v_old when 'banned' then 'unban' else 'reinstate' end when 'banned' then 'ban' else 'suspend' end,
    'user', p_user::text, jsonb_strip_nulls(jsonb_build_object('reason', nullif(v_reason, ''), 'hours', p_hours)));
end $$;

create or replace function public.admin_reset_profile(p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_old text;
begin
  perform private.require_perm('users.moderate');
  select avatar_path into v_old from public.profiles where id = p_user for update;
  if not found then perform private.fail('NOT_FOUND'); end if;
  update public.profiles set avatar_path = null, bio = '', display_name = 'Guest ' || upper(substr(md5(gen_random_uuid()::text), 1, 5)), updated_at = now() where id = p_user;
  perform private.notify(p_user, 'account', 'Your profile was reset', 'Your name, bio or photo broke the safety guidelines.', '/safety/');
  perform private.audit('user.reset_profile', 'user', p_user::text);
  return v_old;
end $$;

create or replace function public.admin_end_session(p_session uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('users.moderate');
  if char_length(private.clean_text(p_reason)) < 3 then perform private.fail('REASON_REQUIRED'); end if;
  perform private.end_session(p_session, 'moderation', auth.uid());
  perform private.audit('session.end', 'session', p_session::text, jsonb_build_object('reason', private.clean_text(p_reason)));
end $$;

create or replace function public.admin_reports(p_status text, p_offset int) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('reports.manage');
  return (select coalesce(jsonb_agg(x), '[]') from (
    select r.*, case when p.id is null then 'deleted' when private.is_active(p) then 'active' else p.status end as reported_status, p.avatar_path as reported_avatar,
      (select count(*) from public.reports o where o.reported_id = r.reported_id) as reported_total
    from public.reports r left join public.profiles p on p.id = r.reported_id
    where p_status is null or r.status = p_status or (p_status = 'active' and r.status in ('open', 'reviewing'))
    order by (r.category = 'underage' and r.status in ('open', 'reviewing')) desc, r.created_at desc limit 51 offset greatest(coalesce(p_offset, 0), 0)) x);
end $$;
create or replace function public.admin_report_update(p_id bigint, p_status text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('reports.manage');
  update public.reports set status = p_status, staff_note = nullif(private.clean_text(p_note), ''), handled_by = auth.uid(), updated_at = now() where id = p_id;
  if not found then perform private.fail('NOT_FOUND'); end if;
  perform private.audit('report.' || p_status, 'report', p_id::text, jsonb_build_object('note', private.clean_text(p_note)));
end $$;

-- ── Matching ──
create or replace function public.admin_save_gender(p_code text, p_label text, p_enabled boolean, p_queue boolean, p_seek boolean, p_sort int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('matching.manage');
  insert into public.gender_options (code, label, enabled, queue_enabled, seek_enabled, sort_order)
    values (p_code, private.clean_text(p_label), p_enabled, p_queue, p_seek, coalesce(p_sort, 100))
  on conflict (code) do update set label = excluded.label, enabled = excluded.enabled, queue_enabled = excluded.queue_enabled, seek_enabled = excluded.seek_enabled, sort_order = excluded.sort_order;
  if not exists (select 1 from public.gender_options where enabled) then perform private.fail('LAST_GENDER'); end if;
  perform private.audit('gender.save', 'gender', p_code, jsonb_build_object('label', p_label, 'enabled', p_enabled, 'queue', p_queue, 'seek', p_seek));
end $$;
create or replace function public.admin_delete_gender(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('matching.manage');
  if exists (select 1 from public.profiles where gender = p_code) then perform private.fail('GENDER_IN_USE'); end if;
  delete from public.gender_options where code = p_code;
  if not exists (select 1 from public.gender_options where enabled) then perform private.fail('LAST_GENDER'); end if;
  perform private.audit('gender.delete', 'gender', p_code);
end $$;

create or replace function public.admin_set_setting(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.platform_settings; v jsonb; u jsonb; ok boolean := true;
begin
  select * into s from public.platform_settings where key = p_key for update;
  if not found then perform private.fail('NOT_FOUND'); end if;
  perform private.require_perm(case s.section when 'matching' then 'matching.manage' when 'country' then 'countries.manage' else 'settings.manage' end);
  if p_value is null then ok := false;
  elsif s.kind = 'bool' then ok := jsonb_typeof(p_value) = 'boolean';
  elsif s.kind = 'int' then
    ok := jsonb_typeof(p_value) = 'number';
    if ok then ok := p_value::numeric = trunc(p_value::numeric) and p_value::numeric between s.min_value and s.max_value; end if;
  elsif s.kind = 'text' then ok := jsonb_typeof(p_value) = 'string' and char_length(p_value #>> '{}') <= s.max_value;
  else
    ok := jsonb_typeof(p_value) = 'array';
    if ok then ok := jsonb_array_length(p_value) between 1 and 10; end if;
    if ok then for v in select * from jsonb_array_elements(p_value) loop
      if jsonb_typeof(v) <> 'object' then ok := false; exit; end if;
      u := case jsonb_typeof(v -> 'urls') when 'string' then jsonb_build_array(v -> 'urls') when 'array' then v -> 'urls' else '[]' end;
      if jsonb_array_length(u) = 0 or exists (select 1 from jsonb_array_elements_text(u) t where t !~ '^(stun|stuns|turn|turns):\S+$') then ok := false; exit; end if;
    end loop; end if;
  end if;
  if not ok then perform private.fail('INVALID_SETTING'); end if;
  update public.platform_settings set value = p_value, updated_at = now(), updated_by = auth.uid() where key = p_key;
  -- TURN passwords must not end up in the log.
  perform private.audit('setting.update', 'setting', p_key, case when s.kind = 'ice' then '{}' else jsonb_build_object('from', s.value, 'to', p_value) end);
end $$;

create or replace function public.admin_log_brand(p_slot text, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('settings.manage');
  if p_slot not in ('icon', 'logo', 'share') or p_action not in ('replace', 'restore') then perform private.fail('INVALID_REQUEST'); end if;
  perform private.audit('brand.' || p_action, 'brand', p_slot);
end $$;

-- ── Countries ──
create or replace function public.admin_countries() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('countries.manage');
  return jsonb_build_object('mine', private.request_country(),
    'blocks', (select coalesce(jsonb_agg(to_jsonb(b)), '[]') from public.country_blocks b),
    'attempts', (select coalesce(jsonb_agg(x), '[]') from (select country_code, sum(attempts) as attempts, max(last_at) as last_at,
        sum(attempts) filter (where day > current_date - 7) as week from public.country_block_attempts group by 1 order by 2 desc) x));
end $$;
create or replace function public.admin_set_country(p_code text, p_blocked boolean, p_reason text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('countries.manage');
  if p_blocked then
    insert into public.country_blocks (country_code, reason, blocked_by) values (upper(p_code), private.clean_text(p_reason), auth.uid())
      on conflict (country_code) do update set reason = excluded.reason;
  else delete from public.country_blocks where country_code = upper(p_code); end if;
  perform private.audit(case when p_blocked then 'country.block' else 'country.unblock' end, 'country', upper(p_code), jsonb_build_object('reason', p_reason));
end $$;

-- ── Support: staff side ──
create or replace function public.admin_support_inbox() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('support.handle');
  return jsonb_build_object(
    'requests', (select coalesce(jsonb_agg(x), '[]') from (select r.id, r.origin, r.subject, r.message, r.status, r.created_at, r.user_id, r.admin_id = auth.uid() as mine,
        p.display_name, p.gender, p.status as user_status, private.is_active(p) as user_active from public.support_requests r join public.profiles p on p.id = r.user_id where r.status = 'pending' order by r.created_at) x),
    'conversations', (select coalesce(jsonb_agg(x), '[]') from (select c.id, c.user_id, c.admin_id, c.admin_name, c.status, c.video_status, c.created_at, c.last_message_at, c.closed_at,
        r.subject, r.origin, p.display_name, p.gender, coalesce(s.last_seen_at > now() - interval '75 seconds', false) as online,
        (select count(*) from public.support_messages m where m.conversation_id = c.id and m.sender_kind = 'user' and m.created_at > c.admin_last_read_at) as unread
      from public.support_conversations c join public.support_requests r on r.id = c.request_id join public.profiles p on p.id = c.user_id
      left join public.user_presence s on s.user_id = c.user_id
      order by (c.status = 'active') desc, c.last_message_at desc limit 200) x));
end $$;
create or replace function public.admin_support_accept(p_request uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.support_requests; v uuid;
begin
  perform private.require_perm('support.handle');
  update public.support_requests set status = 'accepted', admin_id = auth.uid(), responded_at = now() where id = p_request and origin = 'user' and status = 'pending' returning * into r;
  if not found then perform private.fail('NOT_FOUND'); end if;
  v := private.support_open(r, auth.uid());
  perform private.notify(r.user_id, 'support', 'Support has replied', 'Someone from the DualStrangers team has joined your request.', '/support/');
  perform private.audit('support.accept', 'support', v::text, jsonb_build_object('user', r.user_id));
  return v;
end $$;
create or replace function public.admin_support_invite(p_user uuid, p_subject text, p_message text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.require_perm('support.handle');
  perform private.rate_limit('support_invite', 20, 3600);
  if not exists (select 1 from public.profiles where id = p_user) then perform private.fail('NOT_FOUND'); end if;
  if exists (select 1 from public.support_requests where user_id = p_user and status = 'pending')
    or exists (select 1 from public.support_conversations where user_id = p_user and status = 'active') then perform private.fail('SUPPORT_OPEN'); end if;
  if exists (select 1 from public.support_requests where user_id = p_user and origin = 'admin' and status = 'declined' and responded_at > now() - interval '24 hours') then
    perform private.fail('INVITE_DECLINED'); end if;
  insert into public.support_requests (user_id, origin, subject, message, admin_id) values (p_user, 'admin', private.clean_text(p_subject), private.clean_text(p_message), auth.uid()) returning id into v_id;
  perform private.push(p_user, 'support_invite', jsonb_build_object('id', v_id, 'subject', private.clean_text(p_subject), 'message', private.clean_text(p_message)));
  perform private.audit('support.invite', 'user', p_user::text, jsonb_build_object('subject', p_subject));
end $$;
create or replace function public.admin_support_withdraw(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('support.handle');
  update public.support_requests set status = 'cancelled', responded_at = now() where id = p_request and origin = 'admin' and status = 'pending';
end $$;
create or replace function public.admin_support_join(p_conv uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('support.handle');
  update public.support_conversations set admin_id = auth.uid(), admin_name = private.staff_name(), video_status = 'none' where id = p_conv and status = 'active' and admin_id is distinct from auth.uid();
  if not found then perform private.fail('NOT_FOUND'); end if;
  perform private.support_say(p_conv, 'system', 'DualStrangers', 'Official support: ' || private.staff_name() || ' from the DualStrangers team has joined this conversation.');
  perform private.audit('support.join', 'support', p_conv::text);
end $$;

-- ── Staff and roles ──
create or replace function public.admin_staff() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('staff.assign');
  return jsonb_build_object(
    'staff', (select coalesce(jsonb_agg(jsonb_build_object('id', r.user_id, 'role', r.role, 'display_name', r.display_name, 'email', u.email, 'created_at', r.created_at, 'last_sign_in_at', u.last_sign_in_at) order by r.created_at), '[]')
              from public.admin_roles r join auth.users u on u.id = r.user_id),
    'permissions', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.admin_role_permissions p));
end $$;
-- Super Admins may appoint moderators and support staff. Only an Owner may touch higher roles.
create or replace function public.admin_assign_role(p_email text, p_role text, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user auth.users; v_old text;
begin
  perform private.require_perm('staff.assign');
  perform pg_advisory_xact_lock(735502);
  if p_role is null or p_role not in ('owner', 'super_admin', 'moderator', 'support') then perform private.fail('INVALID_REQUEST'); end if;
  select * into v_user from auth.users where lower(email) = lower(btrim(p_email)) and not is_anonymous;
  if not found then perform private.fail('STAFF_NOT_FOUND'); end if;
  if v_user.email_confirmed_at is null then perform private.fail('STAFF_UNCONFIRMED'); end if;
  select role into v_old from public.admin_roles where user_id = v_user.id;
  if private.staff_role() <> 'owner' and (p_role in ('owner', 'super_admin') or v_old in ('owner', 'super_admin')) then perform private.fail('FORBIDDEN'); end if;
  if v_old = 'owner' and p_role <> 'owner' and (select count(*) from public.admin_roles where role = 'owner') = 1 then perform private.fail('LAST_OWNER'); end if;
  insert into public.admin_roles (user_id, role, display_name, granted_by) values (v_user.id, p_role, private.clean_text(p_name), auth.uid())
    on conflict (user_id) do update set role = excluded.role, display_name = excluded.display_name, granted_by = excluded.granted_by;
  perform private.audit('staff.assign', 'staff', v_user.id::text, jsonb_build_object('role', p_role, 'was', v_old, 'name', p_name));
end $$;
create or replace function public.admin_remove_role(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_old text;
begin
  perform private.require_perm('staff.assign');
  perform pg_advisory_xact_lock(735502);
  select role into v_old from public.admin_roles where user_id = p_user;
  if not found then perform private.fail('NOT_FOUND'); end if;
  if private.staff_role() <> 'owner' and v_old in ('owner', 'super_admin') then perform private.fail('FORBIDDEN'); end if;
  if v_old = 'owner' and (select count(*) from public.admin_roles where role = 'owner') = 1 then perform private.fail('LAST_OWNER'); end if;
  perform private.audit('staff.remove', 'staff', p_user::text, jsonb_build_object('was', v_old));
  delete from public.admin_roles where user_id = p_user;
end $$;
create or replace function public.admin_set_permission(p_role text, p_permission text, p_allowed boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.staff_role() is distinct from 'owner' then perform private.fail('FORBIDDEN'); end if;
  if p_allowed then insert into public.admin_role_permissions (role, permission) values (p_role, p_permission) on conflict do nothing;
  else delete from public.admin_role_permissions where role = p_role and permission = p_permission; end if;
  perform private.audit('staff.permission', 'role', p_role, jsonb_build_object('permission', p_permission, 'allowed', p_allowed));
end $$;
create or replace function public.admin_logs(p_offset int) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('audit.view');
  return (select coalesce(jsonb_agg(x), '[]') from (select * from public.admin_audit_logs order by id desc limit 101 offset greatest(coalesce(p_offset, 0), 0)) x);
end $$;

-- ═════════════════════════ First owner and housekeeping ═════════════════════════

-- Run once in the Supabase SQL Editor. Not reachable from the website, and refuses
-- to run again once an owner exists.
create or replace function private.create_first_owner(p_email text, p_name text default 'Owner') returns text
language plpgsql security definer set search_path = '' as $$
declare v auth.users;
begin
  perform pg_advisory_xact_lock(735502);
  if exists (select 1 from public.admin_roles where role = 'owner') then raise exception 'An owner already exists. Use the Admin Roles page.'; end if;
  select * into v from auth.users where lower(email) = lower(btrim(p_email)) and not is_anonymous;
  if not found then raise exception 'No user with that email. Create it first in Authentication → Users → Add user.'; end if;
  if v.email_confirmed_at is null then raise exception 'That email is not confirmed. Create the user with "Auto Confirm User" ticked.'; end if;
  insert into public.admin_roles (user_id, role, display_name) values (v.id, 'owner', p_name)
    on conflict (user_id) do update set role = 'owner', display_name = excluded.display_name;
  insert into public.admin_audit_logs (actor_name, actor_role, action, target_type, target_id) values ('SQL Editor', 'system', 'staff.first_owner', 'staff', v.id::text);
  return 'Owner created for ' || v.email;
end $$;

create or replace function private.housekeeping() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.sweep();
  delete from public.conversations c where created_at < now() - make_interval(days => private.num('match_record_days'))
    and not exists (select 1 from public.active_session_members a join public.video_sessions s on s.id = a.session_id where s.conversation_id = c.id);
  delete from public.notifications where created_at < now() - interval '90 days';
  delete from private.rate_limits where window_start < now() - interval '1 day';
  delete from auth.users u using public.profiles p left join public.user_presence s on s.user_id = p.id
    where u.id = p.id and u.is_anonymous and p.status <> 'banned' and p.avatar_path is null
      and coalesce(s.last_seen_at, p.created_at) < now() - make_interval(days => private.num('inactive_guest_days'));
end $$;
-- DualStrangers.cv — 3/3: grants, Row Level Security, Realtime, Storage, schedule.

-- ───────────── Tables: nothing is writable from the browser ─────────────
do $$
declare t text;
begin
  foreach t in array array['gender_options','platform_settings','profiles','user_preferences','user_presence','blocks','conversations','conversation_members',
    'video_queue','video_sessions','active_session_members','reports','notifications','country_blocks','country_block_attempts',
    'admin_roles','admin_role_permissions','admin_audit_logs','support_requests','support_conversations','support_messages'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    -- Reading still requires a policy below. user_presence and active_session_members have none.
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
revoke all on private.rate_limits from public, anon, authenticated;
grant select on public.gender_options to anon;

do $$
declare p record;
begin
  for p in select policyname, tablename from pg_policies where schemaname = 'public' and policyname like 'ds:%' loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

create policy "ds: read genders" on public.gender_options for select to anon, authenticated using (enabled or private.has_perm('matching.manage'));
create policy "ds: read settings" on public.platform_settings for select to authenticated using (is_public or private.has_perm('settings.manage')
  or (section = 'matching' and private.has_perm('matching.manage')) or (section = 'country' and private.has_perm('countries.manage')));
create policy "ds: own profile" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "ds: own preferences" on public.user_preferences for select to authenticated using (user_id = (select auth.uid()));
create policy "ds: own blocks" on public.blocks for select to authenticated using (blocker_id = (select auth.uid()));
create policy "ds: own memberships" on public.conversation_members for select to authenticated using (user_id = (select auth.uid()));
create policy "ds: own conversations" on public.conversations for select to authenticated using (
  exists (select 1 from public.conversation_members m where m.conversation_id = conversations.id and m.user_id = (select auth.uid())));
create policy "ds: own queue row" on public.video_queue for select to authenticated using (user_id = (select auth.uid()) or (select private.has_perm('live.view')));
create policy "ds: own sessions" on public.video_sessions for select to authenticated using ((select auth.uid()) in (user_a, user_b) or (select private.has_perm('live.view')));
create policy "ds: own notifications" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy "ds: staff reports" on public.reports for select to authenticated using ((select private.has_perm('reports.manage')));
create policy "ds: staff country blocks" on public.country_blocks for select to authenticated using ((select private.has_perm('countries.manage')));
create policy "ds: staff country attempts" on public.country_block_attempts for select to authenticated using ((select private.has_perm('countries.manage')));
create policy "ds: staff audit" on public.admin_audit_logs for select to authenticated using ((select private.has_perm('audit.view')));
create policy "ds: own role" on public.admin_roles for select to authenticated using (user_id = (select auth.uid()) or (select private.has_perm('staff.assign')));
create policy "ds: staff permissions" on public.admin_role_permissions for select to authenticated using ((select private.staff_role()) is not null);
create policy "ds: support requests" on public.support_requests for select to authenticated using (user_id = (select auth.uid()) or (select private.has_perm('support.handle')));
create policy "ds: support conversations" on public.support_conversations for select to authenticated using (user_id = (select auth.uid()) or (select private.has_perm('support.handle')));
create policy "ds: support messages" on public.support_messages for select to authenticated using ((select private.has_perm('support.handle'))
  or exists (select 1 from public.support_conversations c where c.id = support_messages.conversation_id and c.user_id = (select auth.uid())));

-- ───────────── Functions: an explicit allow-list ─────────────
do $$
declare
  f record;
  public_api text[] := array['bootstrap'];
  signed_in text[] := array['enter','heartbeat','update_profile','set_avatar','delete_account','start_search','poll_search','stop_search','leave_session','session_ping',
    'block_peer','unblock','list_blocks','report_peer','read_notifications',
    'support_ask','support_respond','support_cancel','support_state','support_messages_list','support_send','support_video','support_ice','support_close','may_use_turn',
    'admin_me','admin_stats','admin_live','admin_users','admin_user','admin_set_user_status','admin_reset_profile','admin_end_session','admin_reports','admin_report_update',
    'admin_save_gender','admin_delete_gender','admin_set_setting','admin_log_brand','admin_countries','admin_set_country','admin_support_inbox','admin_support_accept','admin_support_invite',
    'admin_support_withdraw','admin_support_join','admin_staff','admin_assign_role','admin_remove_role','admin_set_permission','admin_logs'];
begin
  for f in select p.oid::regprocedure as sig, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'private' or (n.nspname = 'public' and p.proname = any (public_api || signed_in)) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

-- ───────────── Realtime: private channels only ─────────────
-- user:<id>      server → one person            (they may only listen)
-- session:<id>   the two people in a live call  (WebRTC signalling)
-- support:<id>   visitor + staff member, only while video support is accepted
-- admin:live     staff
create or replace function private.realtime_write(p_topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case split_part(p_topic, ':', 1)
    when 'session' then exists (select 1 from public.active_session_members where user_id = auth.uid() and session_id::text = split_part(p_topic, ':', 2))
    when 'support' then exists (select 1 from public.support_conversations where id::text = split_part(p_topic, ':', 2)
      and auth.uid() in (user_id, admin_id) and status = 'active' and video_status = 'accepted')
    else false end $$;
create or replace function private.realtime_read(p_topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_topic = 'user:' || auth.uid()::text
      or (p_topic = 'admin:live' and private.staff_role() is not null)
      or private.realtime_write(p_topic) $$;
revoke all on function private.realtime_read(text), private.realtime_write(text) from public, anon, authenticated;

grant usage on schema private to anon, authenticated, service_role;
grant execute on function private.has_perm(text) to anon, authenticated;
grant execute on function private.staff_role(), private.am_active(), private.has_photo_slot(), private.realtime_read(text), private.realtime_write(text) to authenticated;
grant execute on function public.bootstrap() to anon, authenticated;
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'admin\_%' or p.proname like 'support\_%' or p.proname = any (array['enter','heartbeat','update_profile','set_avatar',
             'delete_account','start_search','poll_search','stop_search','leave_session','session_ping',
             'block_peer','unblock','list_blocks','report_peer','read_notifications','may_use_turn'])) loop
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;

drop policy if exists "ds: listen" on realtime.messages;
drop policy if exists "ds: speak" on realtime.messages;
create policy "ds: listen" on realtime.messages for select to authenticated using (private.realtime_read((select realtime.topic())));
create policy "ds: speak" on realtime.messages for insert to authenticated with check (private.realtime_write((select realtime.topic())));

-- Row changes for the admin console. RLS above decides who receives them.
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then create publication supabase_realtime; end if;
  foreach t in array array['video_queue','video_sessions','reports','support_requests','support_conversations','support_messages'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ───────────── Storage: profile photos ─────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 524288, array['image/jpeg', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "ds: list own photos" on storage.objects;
drop policy if exists "ds: upload own photo" on storage.objects;
drop policy if exists "ds: delete own photo" on storage.objects;
create policy "ds: list own photos" on storage.objects for select to authenticated using (
  bucket_id = 'avatars' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.has_perm('users.moderate'))));
create policy "ds: upload own photo" on storage.objects for insert to authenticated with check (
  bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.am_active()) and private.has_photo_slot());
create policy "ds: delete own photo" on storage.objects for delete to authenticated using (
  bucket_id = 'avatars' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.has_perm('users.moderate'))));

-- Site logo, icon and sharing picture. Published to /brand/ with the website.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('branding', 'branding', true, 2097152, array['image/png'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "ds: staff branding" on storage.objects;
create policy "ds: staff branding" on storage.objects for all to authenticated
  using (bucket_id = 'branding' and (select private.has_perm('settings.manage')))
  with check (bucket_id = 'branding' and name in ('icon.png', 'logo.png', 'share.png') and (select private.has_perm('settings.manage')));

-- ───────────── Schedule: end dead sessions, apply retention ─────────────
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('dualstrangers-housekeeping', '* * * * *', 'select private.housekeeping()');
exception when others then
  raise notice 'pg_cron is not available (%). Turn it on in Database → Extensions, then run this file again.', sqlerrm;
end $$;

notify pgrst, 'reload schema';
-- DualStrangers.cv — update 1: control centre.
-- For a site that is already running: paste this whole file into the SQL Editor and Run.
-- Safe to run again. Needs the first setup (supabase/setup.sql) to have been run.

-- ───────────────────────── Tables ─────────────────────────
alter table public.user_presence add column if not exists ip inet;
alter table public.user_presence add column if not exists user_agent text;
alter table public.user_presence add column if not exists battery int;
alter table public.gender_options add column if not exists voice_enabled boolean not null default true;
alter table public.profiles add column if not exists gender_locked boolean not null default false;
alter table public.video_queue add column if not exists country text;
alter table public.video_queue add column if not exists seek_country text;
alter table public.support_requests add column if not exists kind text not null default 'text';
create index if not exists user_presence_ip_idx on public.user_presence (ip);

alter table public.reports drop constraint if exists reports_category_check;
alter table public.reports add constraint reports_category_check check (category in
  ('underage', 'nudity', 'harassment', 'hate', 'violence', 'scam', 'impersonation', 'wrong_gender', 'other'));
alter table public.platform_settings drop constraint if exists platform_settings_section_check;
alter table public.platform_settings add constraint platform_settings_section_check check (section in
  ('platform', 'matching', 'country', 'safety', 'network', 'sharing', 'filter', 'appearance'));

create table if not exists public.ip_blocks (
  network    cidr primary key,
  reason     text not null default '' check (char_length(reason) <= 200),
  expires_at timestamptz,
  blocked_by uuid,
  created_at timestamptz not null default now()
);
create table if not exists private.strikes (
  user_id uuid primary key,
  hits    int not null default 1,
  last_at timestamptz not null default now()
);
-- A staff member asking to join a live chat. Opens only when both people have agreed.
create table if not exists public.staff_joins (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.video_sessions (id) on delete cascade,
  admin_id   uuid not null,
  admin_name text not null,
  status     text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'ended')),
  agreed     uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  ended_at   timestamptz
);
create unique index if not exists staff_joins_one_open on public.staff_joins (session_id) where status in ('pending', 'accepted');

insert into public.platform_settings (key, value, kind, min_value, max_value, is_public, section, label, help, sort_order) values
  ('theme', '"ocean"', 'text', 1, 120, true, 'appearance', 'Colour theme', '', 10),
  ('country_matching_enabled', 'false', 'bool', null, null, true, 'matching', 'Let people choose a country', 'Adds a country choice to the start screen. While this is off the choice is hidden and matching is worldwide.', 15),
  ('photo_sharing_enabled', 'false', 'bool', null, null, true, 'sharing', 'Photos in chat', 'People can send photos to each other. They travel directly between the two devices and never reach Supabase.', 10),
  ('voice_notes_enabled', 'false', 'bool', null, null, true, 'sharing', 'Voice notes in chat', 'Same as photos: device to device, never stored on the server.', 20),
  ('collect_battery', 'false', 'bool', null, null, true, 'platform', 'Collect battery level', 'Shows the phone battery level in the Live Center. Only some browsers share it (Chrome on Android).', 70),
  ('word_filter_enabled', 'true', 'bool', null, null, true, 'filter', 'Block bad words', 'A message with a word from the list is not sent.', 10),
  ('word_filter_warnings', '1', 'int', 0, 10, true, 'filter', 'Warnings before a block', '0 blocks at the first bad word.', 20),
  ('word_filter_minutes', '60', 'int', 1, 10080, true, 'filter', 'Block length (minutes)', '', 30),
  ('bad_words', '"fuck, fucking, motherfucker, bitch, whore, slut, cunt, nigger, nigga, faggot, retard, rape, porn, xxx, nudes, magi, khanki, chudi, choda, chodna, madarchod, bainchod, behenchod, bhenchod, chutiya, randi, bokachoda, মাগি, খানকি, চুদি, চোদা, মাদারচোদ, বোকাচোদা"', 'text', 0, 6000, true, 'filter', 'Bad words', 'Separate with commas. Whole words only, in any language.', 40)
on conflict (key) do nothing;

-- ───────────────────────── Connection details ─────────────────────────
-- Cloudflare writes cf-connecting-ip in front of Supabase; the other header is a fallback.
create or replace function private.request_ip() returns inet
language plpgsql stable set search_path = '' as $$
declare h json := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
begin
  return coalesce(nullif(h ->> 'cf-connecting-ip', ''), nullif(btrim(split_part(h ->> 'x-forwarded-for', ',', 1)), ''))::inet;
exception when others then return null;
end $$;
create or replace function private.ip_blocked() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.staff_role() is null and exists (select 1 from public.ip_blocks where network >>= private.request_ip() and (expires_at is null or expires_at > now())) $$;

create or replace function private.touch(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.user_presence (user_id, country, ip, user_agent)
    values (p_user, left(private.request_country(), 2), private.request_ip(), left(nullif(current_setting('request.headers', true), '')::json ->> 'user-agent', 300))
  on conflict (user_id) do update set last_seen_at = now(), country = excluded.country, ip = excluded.ip, user_agent = excluded.user_agent $$;

create or replace function public.set_battery(p_level int) returns void
language sql security definer set search_path = '' as $$
  update public.user_presence set battery = p_level where user_id = auth.uid() and p_level between 0 and 100 and private.flag('collect_battery') $$;

create or replace function private.require_user(p_onboarded boolean default true) returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare me public.profiles;
begin
  if auth.uid() is null then perform private.fail('NOT_AUTHENTICATED'); end if;
  select * into me from public.profiles where id = auth.uid();
  if not found then perform private.fail('NO_PROFILE'); end if;
  if private.ip_blocked() then perform private.fail('IP_BLOCKED'); end if;
  if private.country_blocked() then perform private.fail('COUNTRY_BLOCKED'); end if;
  if not private.is_active(me) then perform private.fail(case me.status when 'banned' then 'ACCOUNT_BANNED' else 'ACCOUNT_SUSPENDED' end); end if;
  if private.flag('maintenance_mode') then perform private.fail('MAINTENANCE'); end if;
  if p_onboarded and not me.onboarded then perform private.fail('PROFILE_INCOMPLETE'); end if;
  return me;
end $$;

create or replace function public.bootstrap() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if private.ip_blocked() then return jsonb_build_object('blocked', true, 'why', 'ip'); end if;
  if private.country_blocked() then
    insert into public.country_block_attempts as a (country_code, attempts) values (left(private.request_country(), 2), 1)
    on conflict (country_code, day) do update set attempts = a.attempts + 1, last_at = now();
    return jsonb_build_object('blocked', true);
  end if;
  return jsonb_build_object('blocked', false,
    'settings', (select jsonb_object_agg(key, value) from public.platform_settings where is_public),
    'genders', (select jsonb_agg(jsonb_build_object('code', code, 'label', label, 'queue', queue_enabled, 'seek', seek_enabled, 'voice', voice_enabled) order by sort_order, code)
                from public.gender_options where enabled),
    'brand', (select jsonb_object_agg(split_part(name, '.', 1), extract(epoch from updated_at)::bigint) from storage.objects where bucket_id = 'branding'),
    'online', case when private.flag('show_online_count') then
      (select count(*) from public.user_presence where last_seen_at > now() - interval '75 seconds') end);
end $$;

-- ───────────────────────── Matching ─────────────────────────
create or replace function private.make_pair(q public.video_queue, c public.video_queue) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_conv uuid; v_session uuid;
begin
  insert into public.conversations default values returning id into v_conv;
  insert into public.conversation_members (conversation_id, user_id) values (v_conv, q.user_id), (v_conv, c.user_id);
  insert into public.video_sessions (mode, conversation_id, user_a, user_b, status, connected_at)
    values (q.mode, v_conv, q.user_id, c.user_id,
            case q.mode when 'text' then 'connected' else 'connecting' end, case q.mode when 'text' then now() end)
    returning id into v_session;
  insert into public.active_session_members (user_id, session_id, client_id) values (q.user_id, v_session, q.client_id), (c.user_id, v_session, c.client_id);
  delete from public.video_queue where user_id in (q.user_id, c.user_id);
  return v_session;
end $$;
-- What both people asked for, and blocks. Nothing, staff included, may override this.
create or replace function private.compatible(q public.video_queue, w public.video_queue) returns boolean
language sql stable security definer set search_path = '' as $$
  select w.mode = q.mode and w.user_id <> q.user_id
    and (q.seeking = 'any' or q.seeking = w.gender) and (w.seeking = 'any' or w.seeking = q.gender)
    and (q.seek_country is null or q.seek_country = w.country) and (w.seek_country is null or w.seek_country = q.country)
    and not exists (select 1 from public.blocks b where (b.blocker_id = q.user_id and b.blocked_id = w.user_id) or (b.blocker_id = w.user_id and b.blocked_id = q.user_id)) $$;

create or replace function private.try_match(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  q public.video_queue; c public.video_queue; v_session uuid;
  v_priority int := private.num('priority_wait_seconds');
  v_opposite boolean := private.flag('prefer_opposite_gender');
  v_cooldown interval := make_interval(mins => private.num('skip_cooldown_minutes'));
begin
  select * into q from public.video_queue where user_id = p_user;
  if not found then return jsonb_build_object('state', 'idle'); end if;
  select w.* into c
  from public.video_queue w
  join public.profiles p on p.id = w.user_id
  join public.gender_options g on g.code = w.gender
  where w.last_ping_at > now() - interval '20 seconds'
    and p.onboarded and private.is_active(p) and g.enabled and g.queue_enabled
    and private.compatible(q, w)
    and not exists (select 1 from public.active_session_members m where m.user_id = w.user_id)
    and not exists (select 1 from public.video_sessions s
      where least(s.user_a, s.user_b) = least(q.user_id, w.user_id) and greatest(s.user_a, s.user_b) = greatest(q.user_id, w.user_id)
        and s.end_reason = 'skip' and s.ended_at > now() - v_cooldown)
  order by
    (v_priority > 0 and w.joined_at < now() - make_interval(secs => v_priority)) desc,
    (v_opposite and w.gender <> q.gender) desc,
    random()
  limit 1;
  if not found then return jsonb_build_object('state', 'searching'); end if;
  v_session := private.make_pair(q, c);
  perform private.push(c.user_id, 'matched', jsonb_build_object('client_id', c.client_id));
  return jsonb_build_object('state', 'matched', 'session', private.session_payload(v_session, p_user));
end $$;

drop function if exists public.start_search(text, text, uuid);
create or replace function public.start_search(p_mode text, p_seeking text, p_client uuid, p_country text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.profiles;
begin
  me := private.require_user();
  perform private.rate_limit('search', 40, 60);
  if p_client is null or p_mode is null or p_mode not in ('video', 'text') then perform private.fail('INVALID_REQUEST'); end if;
  if not private.flag(p_mode || '_enabled') then perform private.fail('MODE_DISABLED'); end if;
  if not exists (select 1 from public.gender_options where code = me.gender and enabled and queue_enabled) then perform private.fail('GENDER_PAUSED'); end if;
  if p_seeking = 'any' then
    if not private.flag('any_matching_enabled') then perform private.fail('SEEK_DISABLED'); end if;
  elsif p_seeking is null or not exists (select 1 from public.gender_options where code = p_seeking and enabled and seek_enabled) then
    perform private.fail('SEEK_DISABLED');
  end if;
  if p_country is not null and (p_country !~ '^[A-Z]{2}$' or not private.flag('country_matching_enabled')) then p_country := null; end if;
  insert into public.user_preferences (user_id, seeking) values (me.id, p_seeking)
    on conflict (user_id) do update set seeking = excluded.seeking, updated_at = now();
  perform private.touch(me.id);
  perform pg_advisory_xact_lock(735501);
  perform private.sweep();
  perform private.end_my_session(me.id, 'end', me.id);
  insert into public.video_queue (user_id, mode, gender, seeking, client_id, country, seek_country)
    values (me.id, p_mode, me.gender, p_seeking, p_client, left(private.request_country(), 2), p_country);
  return private.try_match(me.id);
end $$;

-- Staff introduce two people who are both waiting for a chat right now.
create or replace function public.admin_connect(p_a uuid, p_b uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.video_queue; b public.video_queue; v uuid;
begin
  perform private.require_perm('users.moderate');
  perform pg_advisory_xact_lock(735501);
  select * into a from public.video_queue where user_id = p_a and last_ping_at > now() - interval '30 seconds';
  select * into b from public.video_queue where user_id = p_b and last_ping_at > now() - interval '30 seconds';
  if a.user_id is null or b.user_id is null then perform private.fail('NOT_WAITING'); end if;
  if private.compatible(a, b) is not true then perform private.fail('NOT_COMPATIBLE'); end if;
  v := private.make_pair(a, b);
  perform private.push(a.user_id, 'matched', jsonb_build_object('client_id', a.client_id));
  perform private.push(b.user_id, 'matched', jsonb_build_object('client_id', b.client_id));
  perform private.audit('match.manual', 'session', v::text, jsonb_build_object('a', p_a, 'b', p_b));
end $$;
create or replace function public.admin_nudge(p_user uuid, p_mode text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('support.handle');
  perform private.rate_limit('nudge', 60, 3600);
  if p_mode not in ('video', 'text') or not exists (select 1 from public.profiles where id = p_user) then perform private.fail('NOT_FOUND'); end if;
  if exists (select 1 from public.notifications where user_id = p_user and kind = 'account' and link = '/' || p_mode || '/' and created_at > now() - interval '10 minutes') then perform private.fail('RATE_LIMITED'); end if;
  perform private.notify(p_user, 'account', 'Someone would like to chat', 'The DualStrangers team invites you to start a ' || p_mode || ' chat now.', '/' || p_mode || '/');
  perform private.audit('user.nudge', 'user', p_user::text, jsonb_build_object('mode', p_mode));
end $$;

-- ───────────────────────── Staff joining a live chat ─────────────────────────
create or replace function private.end_joins(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.staff_joins; s public.video_sessions;
begin
  update public.staff_joins set status = 'ended', ended_at = now() where session_id = p_session and status in ('pending', 'accepted') returning * into j;
  if not found then return; end if;
  select * into s from public.video_sessions where id = p_session;
  perform private.push(s.user_a, 'staff_left', jsonb_build_object('id', j.id));
  perform private.push(s.user_b, 'staff_left', jsonb_build_object('id', j.id));
end $$;
create or replace function private.end_session(p_session uuid, p_reason text, p_by uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.video_sessions;
begin
  update public.video_sessions set status = 'ended', ended_at = now(), end_reason = p_reason, ended_by = p_by
  where id = p_session and status <> 'ended' returning * into s;
  if not found then return; end if;
  delete from public.active_session_members where session_id = p_session;
  perform private.end_joins(p_session);
  perform private.push(s.user_a, 'session_ended', jsonb_build_object('session_id', s.id, 'reason', p_reason, 'mine', s.user_a is not distinct from p_by));
  perform private.push(s.user_b, 'session_ended', jsonb_build_object('session_id', s.id, 'reason', p_reason, 'mine', s.user_b is not distinct from p_by));
end $$;

create or replace function public.admin_join_ask(p_session uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s public.video_sessions; v uuid;
begin
  perform private.require_perm('users.moderate');
  perform private.rate_limit('staff_join', 30, 600);
  select * into s from public.video_sessions where id = p_session and status <> 'ended' for update;
  if not found then perform private.fail('NOT_FOUND'); end if;
  if exists (select 1 from public.staff_joins where session_id = p_session and status = 'declined' and created_at > now() - interval '10 minutes') then perform private.fail('JOIN_DECLINED'); end if;
  select id into v from public.staff_joins where session_id = p_session and status in ('pending', 'accepted') and admin_id = auth.uid();
  if v is not null then return v; end if;
  if exists (select 1 from public.staff_joins where session_id = p_session and status in ('pending', 'accepted')) then perform private.fail('JOIN_BUSY'); end if;
  insert into public.staff_joins (session_id, admin_id, admin_name) values (p_session, auth.uid(), private.staff_name()) returning id into v;
  perform private.push(s.user_a, 'staff_ask', jsonb_build_object('id', v, 'name', private.staff_name(), 'session_id', p_session));
  perform private.push(s.user_b, 'staff_ask', jsonb_build_object('id', v, 'name', private.staff_name(), 'session_id', p_session));
  perform private.audit('session.join_ask', 'session', p_session::text);
  return v;
end $$;
create or replace function public.staff_join_answer(p_join uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.staff_joins; s public.video_sessions;
begin
  select * into j from public.staff_joins where id = p_join and status = 'pending' for update;
  if not found or not exists (select 1 from public.active_session_members where user_id = auth.uid() and session_id = j.session_id) then perform private.fail('NOT_FOUND'); end if;
  select * into s from public.video_sessions where id = j.session_id;
  if p_accept is not true then
    update public.staff_joins set status = 'declined', ended_at = now() where id = p_join;
    perform private.push(s.user_a, 'staff_left', jsonb_build_object('id', p_join)); perform private.push(s.user_b, 'staff_left', jsonb_build_object('id', p_join));
    return;
  end if;
  update public.staff_joins set agreed = array(select distinct unnest(agreed || auth.uid())) where id = p_join returning * into j;
  if s.user_a = any (j.agreed) and s.user_b = any (j.agreed) then
    update public.staff_joins set status = 'accepted' where id = p_join;
    perform private.push(s.user_a, 'staff_joined', jsonb_build_object('id', p_join, 'name', j.admin_name)); perform private.push(s.user_b, 'staff_joined', jsonb_build_object('id', p_join, 'name', j.admin_name));
    insert into public.admin_audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id) values (j.admin_id, j.admin_name, 'system', 'session.joined', 'session', j.session_id::text);
  end if;
end $$;
-- Either person, or the staff member, can end it at any time.
create or replace function public.staff_join_leave(p_join uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.staff_joins;
begin
  select * into j from public.staff_joins where id = p_join;
  if j.admin_id = auth.uid() or exists (select 1 from public.active_session_members where user_id = auth.uid() and session_id = j.session_id) then perform private.end_joins(j.session_id); end if;
end $$;
create or replace function public.admin_join_state(p_join uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm('users.moderate');
  return (select jsonb_build_object('status', j.status, 'agreed', cardinality(j.agreed), 'mode', s.mode, 'ice', private.ice_config(),
      'people', jsonb_build_array(private.public_profile(s.user_a), private.public_profile(s.user_b)))
    from public.staff_joins j join public.video_sessions s on s.id = j.session_id where j.id = p_join and j.admin_id = auth.uid());
end $$;

create or replace function private.realtime_write(p_topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case split_part(p_topic, ':', 1)
    when 'session' then exists (select 1 from public.active_session_members where user_id = auth.uid() and session_id::text = split_part(p_topic, ':', 2))
    when 'support' then exists (select 1 from public.support_conversations where id::text = split_part(p_topic, ':', 2)
      and auth.uid() in (user_id, admin_id) and status = 'active' and video_status = 'accepted')
    -- staff:<join>:<person> only after both people have agreed
    when 'staff' then exists (select 1 from public.staff_joins j join public.active_session_members m on m.session_id = j.session_id
      where j.id::text = split_part(p_topic, ':', 2) and j.status = 'accepted' and m.user_id::text = split_part(p_topic, ':', 3) and auth.uid() in (m.user_id, j.admin_id))
    else false end $$;
create or replace function public.may_use_turn() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.active_session_members where user_id = auth.uid())
      or exists (select 1 from public.support_conversations where auth.uid() in (user_id, admin_id) and status = 'active' and video_status = 'accepted')
      or exists (select 1 from public.staff_joins where admin_id = auth.uid() and status = 'accepted') $$;

create or replace function private.badges(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'support', (select count(*) from public.support_conversations c join public.support_messages m on m.conversation_id = c.id
                where c.user_id = p_user and m.sender_kind <> 'user' and m.created_at > c.user_last_read_at),
    'notifications', (select count(*) from public.notifications where user_id = p_user and read_at is null),
    'invite', (select jsonb_build_object('id', id, 'subject', subject, 'message', message, 'kind', kind) from public.support_requests
               where user_id = p_user and origin = 'admin' and status = 'pending'),
    'support_video', (select id from public.support_conversations where user_id = p_user and status = 'active' and video_status = 'invited' limit 1)) $$;

-- ───────────────────────── Staff inviting someone to talk ─────────────────────────
create or replace function private.invite(p_user uuid, p_subject text, p_message text, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.support_requests (user_id, origin, subject, message, admin_id, kind)
    values (p_user, 'admin', private.clean_text(p_subject), private.clean_text(p_message), auth.uid(), p_kind) returning id into v_id;
  perform private.push(p_user, 'support_invite', jsonb_build_object('id', v_id, 'subject', private.clean_text(p_subject), 'message', private.clean_text(p_message), 'kind', p_kind));
  perform private.audit('support.invite', 'user', p_user::text, jsonb_build_object('subject', p_subject, 'kind', p_kind));
end $$;
drop function if exists public.admin_support_invite(uuid, text, text);
create or replace function public.admin_support_invite(p_user uuid, p_subject text, p_message text, p_kind text default 'text') returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('support.handle');
  perform private.rate_limit('support_invite', 20, 3600);
  if p_kind not in ('text', 'video') then perform private.fail('INVALID_REQUEST'); end if;
  if not exists (select 1 from public.profiles where id = p_user) then perform private.fail('NOT_FOUND'); end if;
  if exists (select 1 from public.support_requests where user_id = p_user and status = 'pending')
    or exists (select 1 from public.support_conversations where user_id = p_user and status = 'active') then perform private.fail('SUPPORT_OPEN'); end if;
  if exists (select 1 from public.support_requests where user_id = p_user and origin = 'admin' and status = 'declined' and responded_at > now() - interval '24 hours') then
    perform private.fail('INVITE_DECLINED'); end if;
  perform private.invite(p_user, p_subject, p_message, p_kind);
end $$;
-- Someone online at random, by gender and country.
create or replace function public.admin_invite_random(p_gender text, p_country text, p_kind text, p_message text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.profiles;
begin
  perform private.require_perm('support.handle');
  perform private.rate_limit('support_invite', 20, 3600);
  if p_kind not in ('text', 'video') then perform private.fail('INVALID_REQUEST'); end if;
  select x.* into p from public.profiles x join public.user_presence s on s.user_id = x.id
  where s.last_seen_at > now() - interval '75 seconds' and x.onboarded and private.is_active(x)
    and (p_gender is null or x.gender = p_gender) and (p_country is null or s.country = p_country)
    and not exists (select 1 from public.active_session_members m where m.user_id = x.id)
    and not exists (select 1 from public.support_requests r where r.user_id = x.id and (r.status = 'pending' or (r.origin = 'admin' and r.status = 'declined' and r.responded_at > now() - interval '24 hours')))
    and not exists (select 1 from public.support_conversations c where c.user_id = x.id and c.status = 'active')
  order by random() limit 1;
  if p.id is null then perform private.fail('NOBODY_FREE'); end if;
  perform private.invite(p.id, 'Chat with the DualStrangers team', p_message, p_kind);
  return jsonb_build_object('id', p.id, 'display_name', p.display_name);
end $$;
create or replace function public.support_respond(p_request uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.support_requests; v uuid;
begin
  update public.support_requests set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now()
    where id = p_request and user_id = auth.uid() and origin = 'admin' and status = 'pending' returning * into r;
  if not found then perform private.fail('NOT_FOUND'); end if;
  if p_accept then
    if r.kind = 'video' and (exists (select 1 from public.active_session_members where user_id = auth.uid()) or exists (select 1 from public.video_queue where user_id = auth.uid())) then perform private.fail('IN_SESSION'); end if;
    v := private.support_open(r, r.admin_id);
    if r.kind = 'video' then update public.support_conversations set video_status = 'accepted' where id = v; end if;
  end if;
  return jsonb_build_object('conversation_id', v);
end $$;

-- ───────────────────────── Word filter ─────────────────────────
-- The browser stops the message itself. Only the matched word is sent here, never the message.
create or replace function public.filter_hit(p_word text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_hits int; v_minutes int := private.num('word_filter_minutes'); v_word text := lower(btrim(p_word));
begin
  if not private.flag('word_filter_enabled') or v_word = '' or not exists (select 1 from public.profiles where id = auth.uid())
    or not exists (select 1 from unnest(string_to_array(private.setting('bad_words') #>> '{}', ',')) w where lower(btrim(w)) = v_word) then return jsonb_build_object('blocked', false); end if;
  insert into private.strikes as s (user_id) values (auth.uid()) on conflict (user_id) do update
    set hits = case when s.last_at < now() - interval '24 hours' then 1 else s.hits + 1 end, last_at = now() returning hits into v_hits;
  if v_hits <= private.num('word_filter_warnings') then return jsonb_build_object('blocked', false, 'left', private.num('word_filter_warnings') - v_hits); end if;
  delete from private.strikes where user_id = auth.uid();
  perform private.apply_status(auth.uid(), 'suspended', 'Bad language in chat. Please keep it friendly.', now() + make_interval(mins => v_minutes));
  perform private.audit('auto.language', 'user', auth.uid()::text, jsonb_build_object('word', v_word, 'minutes', v_minutes));
  return jsonb_build_object('blocked', true);
end $$;

-- ───────────────────────── Gender ─────────────────────────
drop function if exists public.admin_save_gender(text, text, boolean, boolean, boolean, int);
create or replace function public.admin_save_gender(p_code text, p_label text, p_enabled boolean, p_queue boolean, p_seek boolean, p_sort int, p_voice boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('matching.manage');
  insert into public.gender_options (code, label, enabled, queue_enabled, seek_enabled, sort_order, voice_enabled)
    values (p_code, private.clean_text(p_label), p_enabled, p_queue, p_seek, coalesce(p_sort, 100), p_voice)
  on conflict (code) do update set label = excluded.label, enabled = excluded.enabled, queue_enabled = excluded.queue_enabled, seek_enabled = excluded.seek_enabled,
    sort_order = excluded.sort_order, voice_enabled = excluded.voice_enabled;
  if not exists (select 1 from public.gender_options where enabled) then perform private.fail('LAST_GENDER'); end if;
  perform private.audit('gender.save', 'gender', p_code, jsonb_build_object('label', p_label, 'enabled', p_enabled, 'queue', p_queue, 'seek', p_seek, 'voice', p_voice));
end $$;
create or replace function private.keep_gender_lock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.gender_locked and new.gender_locked and new.gender is distinct from old.gender and auth.uid() = old.id then perform private.fail('GENDER_LOCKED'); end if;
  return new;
end $$;
drop trigger if exists keep_gender_lock on public.profiles;
create trigger keep_gender_lock before update of gender on public.profiles for each row execute function private.keep_gender_lock();
create or replace function public.admin_set_gender(p_user uuid, p_gender text, p_locked boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('users.moderate');
  if not exists (select 1 from public.gender_options where code = p_gender) then perform private.fail('INVALID_GENDER'); end if;
  update public.profiles set gender = p_gender, gender_locked = p_locked, gender_changed_at = now(), updated_at = now() where id = p_user;
  if not found then perform private.fail('NOT_FOUND'); end if;
  perform private.end_my_session(p_user, 'moderation', null);
  perform private.notify(p_user, 'account', 'Your gender was corrected', 'Our team changed it after a report. Contact support if this is wrong.', '/support/');
  perform private.audit('user.gender', 'user', p_user::text, jsonb_build_object('gender', p_gender, 'locked', p_locked));
end $$;

-- ───────────────────────── IP blocks ─────────────────────────
create or replace function public.admin_ip_blocks() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('users.ban');
  return jsonb_build_object('mine', host(private.request_ip()), 'blocks', (select coalesce(jsonb_agg(to_jsonb(b) || jsonb_build_object('people',
    (select count(*) from public.user_presence p where p.ip <<= b.network)) order by b.created_at desc), '[]') from public.ip_blocks b));
end $$;
create or replace function public.admin_set_ip(p_network text, p_blocked boolean, p_reason text default '', p_hours int default null) returns void
language plpgsql security definer set search_path = '' as $$
declare n cidr; u uuid;
begin
  perform private.require_perm('users.ban');
  begin n := network(p_network::inet); exception when others then perform private.fail('INVALID_IP'); end;
  if not p_blocked then delete from public.ip_blocks where network = n;
  else
    if masklen(n) < (case family(n) when 4 then 16 else 32 end) then perform private.fail('IP_TOO_WIDE'); end if;
    if n >>= private.request_ip() then perform private.fail('IP_IS_YOURS'); end if;
    insert into public.ip_blocks (network, reason, expires_at, blocked_by) values (n, private.clean_text(p_reason), now() + make_interval(hours => p_hours), auth.uid())
      on conflict (network) do update set reason = excluded.reason, expires_at = excluded.expires_at;
    for u in select user_id from public.user_presence where ip <<= n and last_seen_at > now() - interval '2 minutes' loop
      perform private.end_my_session(u, 'moderation', null); perform private.push(u, 'account', jsonb_build_object('status', 'ip'));
    end loop;
  end if;
  perform private.audit(case when p_blocked then 'ip.block' else 'ip.unblock' end, 'ip', n::text, jsonb_strip_nulls(jsonb_build_object('reason', nullif(p_reason, ''), 'hours', p_hours)));
end $$;

-- ───────────────────────── Live Center and user page ─────────────────────────
create or replace function private.device(s public.user_presence) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('country', coalesce(s.country, 'XX'), 'battery', s.battery)
    || case when private.has_perm('users.moderate') then jsonb_build_object('ip', host(s.ip), 'user_agent', s.user_agent) else '{}' end $$;
create or replace function public.admin_live() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('live.view');
  perform private.sweep();
  return jsonb_build_object(
    'online', (select coalesce(jsonb_agg(x.j), '[]') from (
      select jsonb_build_object('id', p.id, 'display_name', p.display_name, 'gender', g.label, 'gender_code', p.gender, 'seeking', coalesce(q.seeking, up.seeking), 'status', p.status,
        'activity', case when a.session_id is not null then 'in_session' when q.user_id is not null then 'waiting' else 'idle' end, 'mode', q.mode,
        'reports', (select count(*) from public.reports r where r.reported_id = p.id and r.status in ('open', 'reviewing')),
        'support_pending', (select r.status from public.support_requests r where r.user_id = p.id and r.status = 'pending' limit 1),
        'support_active', exists (select 1 from public.support_conversations c where c.user_id = p.id and c.status = 'active')) || private.device(s) as j
      from public.user_presence s join public.profiles p on p.id = s.user_id
      left join public.gender_options g on g.code = p.gender
      left join public.user_preferences up on up.user_id = p.id
      left join public.video_queue q on q.user_id = p.id
      left join public.active_session_members a on a.user_id = p.id
      where s.last_seen_at > now() - interval '75 seconds' order by s.last_seen_at desc limit 300) x),
    'queue', (select coalesce(jsonb_agg(x), '[]') from (
      select q.user_id as id, p.display_name, q.gender, q.seeking, q.mode, q.joined_at, coalesce(q.country, 'XX') as country, q.seek_country
      from public.video_queue q join public.profiles p on p.id = q.user_id order by q.joined_at limit 200) x),
    'sessions', (select coalesce(jsonb_agg(x), '[]') from (
      select s.id, s.mode, s.status, s.created_at, s.connected_at, s.user_a, s.user_b,
        a.display_name as name_a, b.display_name as name_b, a.gender as gender_a, b.gender as gender_b,
        (select j.status from public.staff_joins j where j.session_id = s.id and j.status in ('pending', 'accepted')) as staff,
        (select count(*) from public.reports r where r.reported_id in (s.user_a, s.user_b) and r.status in ('open', 'reviewing')) as reports
      from public.video_sessions s left join public.profiles a on a.id = s.user_a left join public.profiles b on b.id = s.user_b
      where s.status <> 'ended' order by s.created_at desc limit 200) x));
end $$;
create or replace function public.admin_user(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('users.view');
  return (select jsonb_build_object('profile', to_jsonb(p), 'active', private.is_active(p), 'last_seen_at', s.last_seen_at,
      'online', coalesce(s.last_seen_at > now() - interval '75 seconds', false), 'device', private.device(s),
      'sessions', (select count(*) from public.video_sessions v where v.user_a = p.id or v.user_b = p.id),
      'blocked_by', (select count(*) from public.blocks b where b.blocked_id = p.id),
      'reports', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'category', r.category, 'status', r.status, 'created_at', r.created_at) order by r.id desc), '[]')
                  from public.reports r where r.reported_id = p.id),
      'history', case when private.has_perm('users.moderate') then (select coalesce(jsonb_agg(jsonb_build_object('action', l.action, 'actor', l.actor_name, 'details', l.details, 'at', l.created_at) order by l.id desc), '[]')
                  from public.admin_audit_logs l where l.target_id = p.id::text) else '[]' end)
    from public.profiles p left join public.user_presence s on s.user_id = p.id where p.id = p_user);
end $$;

create or replace function private.housekeeping() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.sweep();
  delete from public.conversations c where created_at < now() - make_interval(days => private.num('match_record_days'))
    and not exists (select 1 from public.active_session_members a join public.video_sessions s on s.id = a.session_id where s.conversation_id = c.id);
  delete from public.notifications where created_at < now() - interval '90 days';
  delete from private.rate_limits where window_start < now() - interval '1 day';
  delete from private.strikes where last_at < now() - interval '1 day';
  delete from public.ip_blocks where expires_at < now();
  -- Connection details are kept for 30 days, and longer only for banned accounts.
  update public.user_presence s set ip = null, user_agent = null, battery = null from public.profiles p
    where p.id = s.user_id and p.status <> 'banned' and s.last_seen_at < now() - interval '30 days' and (s.ip is not null or s.user_agent is not null);
  delete from auth.users u using public.profiles p left join public.user_presence s on s.user_id = p.id
    where u.id = p.id and u.is_anonymous and p.status <> 'banned' and p.avatar_path is null
      and coalesce(s.last_seen_at, p.created_at) < now() - make_interval(days => private.num('inactive_guest_days'));
end $$;

-- ───────────────────────── Access ─────────────────────────
do $$
declare t text; f record;
begin
  foreach t in array array['ip_blocks', 'staff_joins'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  revoke all on private.strikes from public, anon, authenticated;
  for f in select p.oid::regprocedure as sig, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'private' and p.proname not in ('has_perm', 'staff_role', 'am_active', 'has_photo_slot', 'realtime_read', 'realtime_write'))
       or (n.nspname = 'public' and p.proname in ('set_battery', 'bootstrap', 'start_search', 'admin_connect', 'admin_nudge', 'admin_join_ask', 'admin_join_state', 'staff_join_answer', 'staff_join_leave',
          'may_use_turn', 'admin_support_invite', 'admin_invite_random', 'support_respond', 'filter_hit', 'admin_save_gender', 'admin_set_gender', 'admin_ip_blocks', 'admin_set_ip', 'admin_live', 'admin_user')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
grant execute on function public.bootstrap() to anon;

drop policy if exists "ds: staff ip blocks" on public.ip_blocks;
drop policy if exists "ds: staff joins" on public.staff_joins;
create policy "ds: staff ip blocks" on public.ip_blocks for select to authenticated using ((select private.has_perm('users.ban')));
create policy "ds: staff joins" on public.staff_joins for select to authenticated using ((select private.has_perm('users.moderate')));
drop policy if exists "ds: read settings" on public.platform_settings;
create policy "ds: read settings" on public.platform_settings for select to authenticated using (is_public or private.has_perm('settings.manage')
  or (section = 'matching' and private.has_perm('matching.manage')) or (section = 'country' and private.has_perm('countries.manage')));
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'staff_joins') then
    alter publication supabase_realtime add table public.staff_joins;
  end if;
end $$;
notify pgrst, 'reload schema';
-- DualStrangers.cv — update 2: safety tools.
-- For a site that already runs: paste this whole file into the SQL Editor and Run.
-- Safe to run again. Needs supabase/setup.sql (or update-1.sql) to have been run.

alter table public.video_sessions add column if not exists help_by uuid;
alter table public.video_sessions add column if not exists help_at timestamptz;
-- One way: the two people see and hear staff, staff receive nothing from them.
alter table public.staff_joins add column if not exists one_way boolean not null default false;

-- ───────────── A pair separated by staff is kept apart, like a skipped pair ─────────────
create or replace function private.try_match(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  q public.video_queue; c public.video_queue; v_session uuid;
  v_priority int := private.num('priority_wait_seconds');
  v_opposite boolean := private.flag('prefer_opposite_gender');
  v_cooldown interval := make_interval(mins => private.num('skip_cooldown_minutes'));
begin
  select * into q from public.video_queue where user_id = p_user;
  if not found then return jsonb_build_object('state', 'idle'); end if;
  select w.* into c
  from public.video_queue w
  join public.profiles p on p.id = w.user_id
  join public.gender_options g on g.code = w.gender
  where w.last_ping_at > now() - interval '20 seconds'
    and p.onboarded and private.is_active(p) and g.enabled and g.queue_enabled
    and private.compatible(q, w)
    and not exists (select 1 from public.active_session_members m where m.user_id = w.user_id)
    and not exists (select 1 from public.video_sessions s
      where least(s.user_a, s.user_b) = least(q.user_id, w.user_id) and greatest(s.user_a, s.user_b) = greatest(q.user_id, w.user_id)
        and s.end_reason in ('skip', 'moderation') and s.ended_at > now() - v_cooldown)
  order by
    (v_priority > 0 and w.joined_at < now() - make_interval(secs => v_priority)) desc,
    (v_opposite and w.gender <> q.gender) desc,
    random()
  limit 1;
  if not found then return jsonb_build_object('state', 'searching'); end if;
  v_session := private.make_pair(q, c);
  perform private.push(c.user_id, 'matched', jsonb_build_object('client_id', c.client_id));
  return jsonb_build_object('state', 'matched', 'session', private.session_payload(v_session, p_user));
end $$;

-- ───────────── A reload does not end a chat ─────────────
-- The other person is told to wait a few seconds; if nobody returns, their browser ends it.
create or replace function public.session_away(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if not exists (select 1 from public.active_session_members where user_id = auth.uid() and session_id = p_session) then return; end if;
  select user_id into v from public.active_session_members where session_id = p_session and user_id <> auth.uid();
  perform private.push(v, 'peer_away', jsonb_build_object('session_id', p_session));
end $$;

-- ───────────── Asking staff for help from inside a chat ─────────────
create or replace function public.ask_staff_help(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.rate_limit('help', 5, 600);
  if not exists (select 1 from public.active_session_members where user_id = auth.uid() and session_id = p_session) then perform private.fail('NOT_FOUND'); end if;
  update public.video_sessions set help_by = auth.uid(), help_at = now() where id = p_session;
end $$;

-- ───────────── Staff speaking to a live chat at once ─────────────
-- Needs no permission because staff receive no picture, sound or text from the two people.
create or replace function public.admin_speak(p_session uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s public.video_sessions; j public.staff_joins;
begin
  perform private.require_perm('users.moderate');
  perform private.rate_limit('staff_join', 30, 600);
  select * into s from public.video_sessions where id = p_session and status <> 'ended' for update;
  if not found then perform private.fail('NOT_FOUND'); end if;
  select * into j from public.staff_joins where session_id = p_session and status in ('pending', 'accepted');
  if found and j.admin_id <> auth.uid() then perform private.fail('JOIN_BUSY'); end if;
  if found and j.status = 'accepted' then return j.id; end if;
  if found then update public.staff_joins set status = 'accepted', one_way = true, agreed = '{}' where id = j.id returning * into j;
  else insert into public.staff_joins (session_id, admin_id, admin_name, status, one_way) values (p_session, auth.uid(), private.staff_name(), 'accepted', true) returning * into j; end if;
  perform private.push(s.user_a, 'staff_speaks', jsonb_build_object('id', j.id, 'name', j.admin_name, 'session_id', p_session));
  perform private.push(s.user_b, 'staff_speaks', jsonb_build_object('id', j.id, 'name', j.admin_name, 'session_id', p_session));
  perform private.audit('session.speak', 'session', p_session::text);
  return j.id;
end $$;

create or replace function public.staff_join_answer(p_join uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.staff_joins; s public.video_sessions;
begin
  select * into j from public.staff_joins where id = p_join and (status = 'pending' or (status = 'accepted' and one_way)) for update;
  if not found or not exists (select 1 from public.active_session_members where user_id = auth.uid() and session_id = j.session_id) then perform private.fail('NOT_FOUND'); end if;
  select * into s from public.video_sessions where id = j.session_id;
  if p_accept is not true then
    if j.one_way then return; end if;
    update public.staff_joins set status = 'declined', ended_at = now() where id = p_join;
    perform private.push(s.user_a, 'staff_left', jsonb_build_object('id', p_join)); perform private.push(s.user_b, 'staff_left', jsonb_build_object('id', p_join));
    return;
  end if;
  update public.staff_joins set agreed = array(select distinct unnest(agreed || auth.uid())) where id = p_join returning * into j;
  if s.user_a = any (j.agreed) and s.user_b = any (j.agreed) then
    update public.staff_joins set status = 'accepted', one_way = false where id = p_join;
    perform private.push(s.user_a, 'staff_joined', jsonb_build_object('id', p_join, 'name', j.admin_name)); perform private.push(s.user_b, 'staff_joined', jsonb_build_object('id', p_join, 'name', j.admin_name));
    insert into public.admin_audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id) values (j.admin_id, j.admin_name, 'system', 'session.joined', 'session', j.session_id::text);
  end if;
end $$;
create or replace function public.admin_join_state(p_join uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm('users.moderate');
  return (select jsonb_build_object('status', j.status, 'one_way', j.one_way, 'agreed', cardinality(j.agreed), 'mode', s.mode, 'ice', private.ice_config(),
      'people', jsonb_build_array(private.public_profile(s.user_a), private.public_profile(s.user_b)))
    from public.staff_joins j join public.video_sessions s on s.id = j.session_id where j.id = p_join and j.admin_id = auth.uid());
end $$;

-- ───────────── Access ─────────────
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'private' and p.proname = 'try_match') or (n.nspname = 'public' and p.proname in ('session_away', 'ask_staff_help', 'admin_speak', 'staff_join_answer', 'admin_join_state')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
-- DualStrangers update 3: delete accounts and clear the activity log. Safe to run more than once.

-- Removes guest accounts for good, with their profile, preferences and support chats.
-- Reports about them stay, without the link to the account. Returns the photo files to remove.
create or replace function public.admin_delete_users(p_users uuid[], p_reason text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v uuid; v_files text[] := '{}'; v_count int := 0; v_skipped int := 0; v_photo text;
begin
  perform private.require_perm('users.ban');
  if p_users is null or cardinality(p_users) not between 1 and 100 then perform private.fail('INVALID_REQUEST'); end if;
  for v in select distinct unnest(p_users) loop
    if v is null or v = auth.uid() or exists (select 1 from public.admin_roles where user_id = v) or not exists (select 1 from public.profiles where id = v) then
      v_skipped := v_skipped + 1; continue;
    end if;
    select avatar_path into v_photo from public.profiles where id = v;
    if v_photo is not null then v_files := v_files || v_photo; end if;
    perform private.end_my_session(v, 'moderation', auth.uid());
    perform private.push(v, 'account_deleted', '{}'::jsonb);
    delete from private.rate_limits where user_id = v;
    delete from auth.users where id = v;
    perform private.audit('user.delete', 'user', v::text, jsonb_strip_nulls(jsonb_build_object('reason', nullif(left(private.clean_text(p_reason), 300), ''))));
    v_count := v_count + 1;
  end loop;
  return jsonb_build_object('deleted', v_count, 'skipped', v_skipped, 'files', to_jsonb(v_files));
end $$;

-- Only an Owner can clear the log, and the clearing itself is always written down.
create or replace function public.admin_clear_logs(p_days int default 0) returns int
language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  if private.staff_role() is distinct from 'owner' then perform private.fail('FORBIDDEN'); end if;
  if p_days is null or p_days not between 0 and 3650 then perform private.fail('INVALID_REQUEST'); end if;
  delete from public.admin_audit_logs where created_at <= now() - make_interval(days => p_days);
  get diagnostics v = row_count;
  perform private.audit('logs.clear', 'log', 'activity', jsonb_build_object('entries', v, 'older_than_days', p_days));
  return v;
end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('admin_delete_users', 'admin_clear_logs') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
notify pgrst, 'reload schema';
-- DualStrangers update 4: matching that stays fast with many thousands of people. Safe to run more than once.

create index if not exists active_session_members_ping_idx on public.active_session_members (last_ping_at);
create index if not exists user_presence_seen_only_idx on public.user_presence (last_seen_at);

-- Ends chats whose people vanished. Looks only at stale rows instead of every live chat.
create or replace function private.sweep() returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  delete from public.video_queue where last_ping_at < now() - interval '30 seconds';
  for r in
    select s.id from public.video_sessions s
    where s.status <> 'ended' and s.created_at < now() - interval '5 seconds'
      and s.id in (select m.session_id from public.active_session_members m where m.last_ping_at <= now() - interval '90 seconds' order by m.last_ping_at limit 200)
    limit 50 for update skip locked
  loop perform private.end_session(r.id, 'timeout', null); end loop;
  -- Rarely needed: a chat that lost a member row altogether, such as a removed account.
  if random() < 0.002 or (select count(*) from (select 1 from public.active_session_members limit 500) x) < 500 then
    for r in
      select s.id from public.video_sessions s
      where s.status <> 'ended' and s.created_at < now() - interval '5 seconds'
        and (select count(*) from public.active_session_members m where m.session_id = s.id) < 2
      limit 50 for update skip locked
    loop perform private.end_session(r.id, 'timeout', null); end loop;
  end if;
end $$;

-- Same rules as before. The cheap conditions come first, so a long queue of people
-- who cannot match anyway costs almost nothing.
create or replace function private.try_match(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  q public.video_queue; c public.video_queue; v_session uuid;
  v_priority int := private.num('priority_wait_seconds');
  v_opposite boolean := private.flag('prefer_opposite_gender');
  v_cooldown interval := make_interval(mins => private.num('skip_cooldown_minutes'));
begin
  select * into q from public.video_queue where user_id = p_user;
  if not found then return jsonb_build_object('state', 'idle'); end if;
  select w.* into c
  from public.video_queue w
  join public.profiles p on p.id = w.user_id
  join public.gender_options g on g.code = w.gender
  where w.mode = q.mode and w.user_id <> q.user_id
    and (q.seeking = 'any' or w.gender = q.seeking) and w.seeking in ('any', q.gender)
    and w.last_ping_at > now() - interval '20 seconds'
    and p.onboarded and private.is_active(p) and g.enabled and g.queue_enabled
    and private.compatible(q, w)
    and not exists (select 1 from public.active_session_members m where m.user_id = w.user_id)
    and not exists (select 1 from public.video_sessions s
      where least(s.user_a, s.user_b) = least(q.user_id, w.user_id) and greatest(s.user_a, s.user_b) = greatest(q.user_id, w.user_id)
        and s.end_reason in ('skip', 'moderation') and s.ended_at > now() - v_cooldown)
  order by
    (v_priority > 0 and w.joined_at < now() - make_interval(secs => v_priority)) desc,
    (v_opposite and w.gender <> q.gender) desc,
    random()
  limit 1;
  if not found then return jsonb_build_object('state', 'searching'); end if;
  v_session := private.make_pair(q, c);
  perform private.push(c.user_id, 'matched', jsonb_build_object('client_id', c.client_id));
  return jsonb_build_object('state', 'matched', 'session', private.session_payload(v_session, p_user));
end $$;

-- People who wait ask "am I matched yet?" every few seconds. That question no longer queues
-- behind everyone else's; it only tries a new match when nobody else is matching right now.
create or replace function public.poll_search(p_client uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.profiles; q public.video_queue; v_session uuid;
begin
  me := private.require_user();
  perform private.rate_limit('poll', 60, 60);
  select session_id into v_session from public.active_session_members where user_id = me.id and client_id = p_client;
  if v_session is not null then return jsonb_build_object('state', 'matched', 'session', private.session_payload(v_session, me.id)); end if;
  if pg_try_advisory_xact_lock(735501) then
    update public.video_queue set last_ping_at = now() where user_id = me.id and client_id = p_client returning * into q;
    if found then
      if not exists (select 1 from public.gender_options where code = q.gender and enabled and queue_enabled) then
        delete from public.video_queue where user_id = me.id;
        return jsonb_build_object('state', 'paused');
      end if;
      -- Everyone who joins is already compared with all who wait, so in a long queue asking now and then is enough.
      if (select count(*) from (select 1 from public.video_queue limit 200) x) < 200 or random() < 0.1 then return private.try_match(me.id); end if;
      return jsonb_build_object('state', 'searching');
    end if;
  else
    update public.video_queue set last_ping_at = now() where user_id = me.id and client_id = p_client returning * into q;
    if found then return jsonb_build_object('state', 'searching'); end if;
  end if;
  -- Not waiting any more: matched a moment ago, taken over by another tab, or never started.
  select session_id into v_session from public.active_session_members where user_id = me.id and client_id = p_client;
  if v_session is not null then return jsonb_build_object('state', 'matched', 'session', private.session_payload(v_session, me.id)); end if;
  return jsonb_build_object('state', case when exists (select 1 from public.video_queue where user_id = me.id)
    or exists (select 1 from public.active_session_members where user_id = me.id) then 'replaced' else 'idle' end);
end $$;

-- "1,234 online" is counted at most every few seconds once there are many people.
create table if not exists private.online_cache (one boolean primary key default true check (one), n int not null default 0, at timestamptz not null default 'epoch');
insert into private.online_cache default values on conflict do nothing;
create or replace function private.online_count() returns int
language plpgsql security definer set search_path = '' as $$
declare c private.online_cache; v int;
begin
  select * into c from private.online_cache;
  if c.n >= 500 and c.at > now() - interval '10 seconds' then return c.n; end if;
  if c.n >= 500 and not pg_try_advisory_xact_lock(735504) then return c.n; end if;
  select count(*) into v from public.user_presence where last_seen_at > now() - interval '75 seconds';
  if v >= 500 or c.n >= 500 then update private.online_cache set n = v, at = now(); end if;
  return v;
end $$;

create or replace function public.bootstrap() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if private.ip_blocked() then return jsonb_build_object('blocked', true, 'why', 'ip'); end if;
  if private.country_blocked() then
    insert into public.country_block_attempts as a (country_code, attempts) values (left(private.request_country(), 2), 1)
    on conflict (country_code, day) do update set attempts = a.attempts + 1, last_at = now();
    return jsonb_build_object('blocked', true);
  end if;
  return jsonb_build_object('blocked', false,
    'settings', (select jsonb_object_agg(key, value) from public.platform_settings where is_public),
    'genders', (select jsonb_agg(jsonb_build_object('code', code, 'label', label, 'queue', queue_enabled, 'seek', seek_enabled, 'voice', voice_enabled) order by sort_order, code)
                from public.gender_options where enabled),
    'brand', (select jsonb_object_agg(split_part(name, '.', 1), extract(epoch from updated_at)::bigint) from storage.objects where bucket_id = 'branding'),
    'online', case when private.flag('show_online_count') then private.online_count() end);
end $$;

-- The regular heartbeat also carries the colours, so pages need no separate question for them.
create or replace function public.heartbeat() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid()) then perform private.fail('NO_PROFILE'); end if;
  perform private.touch(auth.uid());
  return private.badges(auth.uid()) || jsonb_build_object('theme', (select value from public.platform_settings where key = 'theme'));
end $$;

revoke all on private.online_cache from public, anon, authenticated;
revoke all on function private.online_count(), private.sweep(), private.try_match(uuid) from public, anon, authenticated;
revoke all on function public.poll_search(uuid), public.heartbeat() from public, anon;
grant execute on function public.poll_search(uuid), public.heartbeat() to authenticated;
grant execute on function public.bootstrap() to anon, authenticated;
notify pgrst, 'reload schema';
-- DualStrangers update 5: staff are not counted as visitors. Safe to run more than once.

-- The guest account that a staff member's own browser uses on the public site.
create table if not exists private.staff_guests (user_id uuid primary key references public.profiles (id) on delete cascade, seen_at timestamptz not null default now());
revoke all on private.staff_guests from public, anon, authenticated;

-- The admin console calls this while it is open. That guest then does not appear as online.
create or replace function public.admin_hide_me(p_guest uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.staff_role() is null then perform private.fail('FORBIDDEN'); end if;
  if not exists (select 1 from public.profiles where id = p_guest) then return; end if;
  insert into private.staff_guests (user_id) values (p_guest) on conflict (user_id) do update set seen_at = now();
  update public.user_presence set last_seen_at = least(last_seen_at, now() - interval '2 minutes') where user_id = p_guest;
end $$;

create or replace function private.touch(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.user_presence (user_id, country, ip, user_agent, last_seen_at)
    values (p_user, left(private.request_country(), 2), private.request_ip(), left(nullif(current_setting('request.headers', true), '')::json ->> 'user-agent', 300),
      case when exists (select 1 from private.staff_guests g where g.user_id = p_user and g.seen_at > now() - interval '10 minutes') then now() - interval '2 minutes' else now() end)
  on conflict (user_id) do update set last_seen_at = excluded.last_seen_at, country = excluded.country, ip = excluded.ip, user_agent = excluded.user_agent $$;

revoke all on function private.touch(uuid), public.admin_hide_me(uuid) from public, anon, authenticated;
grant execute on function public.admin_hide_me(uuid) to authenticated;
notify pgrst, 'reload schema';
-- DualStrangers update 6: ads under staff control, and two people who are alone meet again after a skip.
-- Safe to run more than once.

alter table public.platform_settings drop constraint if exists platform_settings_section_check;
alter table public.platform_settings add constraint platform_settings_section_check check (section in
  ('platform', 'matching', 'country', 'safety', 'network', 'sharing', 'filter', 'appearance', 'ads'));

insert into public.platform_settings (key, value, kind, min_value, max_value, is_public, section, label, help, sort_order) values
  ('rematch_alone', 'true', 'bool', null, null, false, 'matching', 'Bring skipped people back when nobody else is free', 'After a skip, others are tried first. If no one else is waiting, the same two people meet again after a few seconds. Blocked people never do.', 45),
  ('online_min', '1', 'int', 1, 100000, true, 'platform', 'Show the online count from', 'The real number appears on the site only when at least this many people are online. Below it, nothing is shown.', 55),
  ('adsense_home', 'true', 'bool', null, null, true, 'ads', 'Google ad on the home page', 'Shows one Google AdSense ad on the home pages, once the number below is filled in.', 10),
  ('adsense_slot', '""', 'text', null, 12, true, 'ads', 'Ad unit number', 'Only after Google has approved the site: the number after data-ad-slot in the ad code. Empty means no Google ad.', 20),
  ('own_ad_enabled', 'false', 'bool', null, null, true, 'ads', 'Show your own ad', 'Master switch for the ad between chats.', 110),
  ('own_ad_on_start', 'true', 'bool', null, null, true, 'ads', 'When someone presses Start', 'The ad comes first. Closing it starts the search.', 120),
  ('own_ad_skips', '5', 'int', 0, 100, true, 'ads', 'After how many skips', 'Counts how often a person presses Next. 0 turns this off.', 130),
  ('own_ad_people', '0', 'int', 0, 100, true, 'ads', 'After how many people', 'Counts the people someone has been connected to. 0 turns this off.', 140),
  ('own_ad_wait', '3', 'int', 0, 10, true, 'ads', 'Seconds before it can be closed', '0 lets people close it at once.', 150),
  ('own_ad_title', '""', 'text', null, 80, true, 'ads', 'Heading', '', 160),
  ('own_ad_text', '""', 'text', null, 200, true, 'ads', 'Text', '', 170),
  ('own_ad_button', '"Learn more"', 'text', null, 30, true, 'ads', 'Button', '', 180),
  ('own_ad_link', '""', 'text', null, 200, true, 'ads', 'Link', 'Must begin with https://', 190)
on conflict (key) do nothing;

-- The picture of the ad lives next to the logo.
drop policy if exists "ds: staff branding" on storage.objects;
create policy "ds: staff branding" on storage.objects for all to authenticated
  using (bucket_id = 'branding' and (select private.has_perm('settings.manage')))
  with check (bucket_id = 'branding' and name in ('icon.png', 'logo.png', 'share.png', 'ad.png') and (select private.has_perm('settings.manage')));
create or replace function public.admin_log_brand(p_slot text, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('settings.manage');
  if p_slot not in ('icon', 'logo', 'share', 'ad') or p_action not in ('replace', 'restore') then perform private.fail('INVALID_REQUEST'); end if;
  perform private.audit('brand.' || p_action, 'brand', p_slot);
end $$;

create or replace function private.try_match(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  q public.video_queue; c public.video_queue; v_session uuid;
  v_priority int := private.num('priority_wait_seconds');
  v_opposite boolean := private.flag('prefer_opposite_gender');
  v_again boolean;
  v_cooldown interval := make_interval(mins => private.num('skip_cooldown_minutes'));
begin
  select * into q from public.video_queue where user_id = p_user;
  if not found then return jsonb_build_object('state', 'idle'); end if;
  -- Someone you skipped comes back only when nobody else is free, and only after a moment of looking.
  v_again := private.flag('rematch_alone') and q.joined_at < now() - interval '2 seconds';
  select w.* into c
  from public.video_queue w
  join public.profiles p on p.id = w.user_id
  join public.gender_options g on g.code = w.gender
  left join lateral (
    select bool_or(s.end_reason = 'moderation') as apart, true as skipped from public.video_sessions s
    where least(s.user_a, s.user_b) = least(q.user_id, w.user_id) and greatest(s.user_a, s.user_b) = greatest(q.user_id, w.user_id)
      and s.end_reason in ('skip', 'moderation') and s.ended_at > now() - v_cooldown
    having count(*) > 0) h on true
  where w.mode = q.mode and w.user_id <> q.user_id
    and (q.seeking = 'any' or w.gender = q.seeking) and w.seeking in ('any', q.gender)
    and w.last_ping_at > now() - interval '20 seconds'
    and p.onboarded and private.is_active(p) and g.enabled and g.queue_enabled
    and private.compatible(q, w)
    and not exists (select 1 from public.active_session_members m where m.user_id = w.user_id)
    and (h.skipped is null or (v_again and not h.apart and w.joined_at < now() - interval '2 seconds'))
  order by
    (h.skipped is not null),
    (v_priority > 0 and w.joined_at < now() - make_interval(secs => v_priority)) desc,
    (v_opposite and w.gender <> q.gender) desc,
    random()
  limit 1;
  if not found then return jsonb_build_object('state', 'searching'); end if;
  v_session := private.make_pair(q, c);
  perform private.push(c.user_id, 'matched', jsonb_build_object('client_id', c.client_id));
  return jsonb_build_object('state', 'matched', 'session', private.session_payload(v_session, p_user));
end $$;

revoke all on function private.try_match(uuid), public.admin_log_brand(text, text) from public, anon, authenticated;
grant execute on function public.admin_log_brand(text, text) to authenticated;
notify pgrst, 'reload schema';
