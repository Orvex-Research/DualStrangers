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
  ('maintenance_mode', 'false', 'bool', null, null, true, 'platform', 'Maintenance mode', 'Stops new matches and messages for everyone except staff.', 10),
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
  ('message_retention_days', '30', 'int', 1, 3650, true, 'safety', 'Message retention (days)', 'Chats that were not saved by both people are deleted after this.', 30),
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
  last_seen_at timestamptz not null default now()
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

-- ───────────────────────── Private chat ─────────────────────────

create table if not exists public.conversations (
  id              uuid primary key default gen_random_uuid(),
  saved           boolean not null default false, -- both people chose to stay in touch
  closed          boolean not null default false, -- read-only
  created_at      timestamptz not null default now(),
  last_message_at timestamptz
);
create index if not exists conversations_retention_idx on public.conversations (created_at) where not saved;

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  wants_to_keep   boolean not null default false,
  last_read_at    timestamptz not null default now(),
  cleared_at      timestamptz,                    -- "delete for me": older messages are hidden
  primary key (conversation_id, user_id)
);
create index if not exists conversation_members_user_idx on public.conversation_members (user_id);

create table if not exists public.messages (
  id              bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id       uuid not null references public.profiles (id) on delete cascade,
  body            text not null check (char_length(body) between 1 and 1000),
  created_at      timestamptz not null default now()
);
create index if not exists messages_conversation_idx on public.messages (conversation_id, id desc);
create index if not exists messages_sender_idx on public.messages (sender_id);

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
  evidence        jsonb,                          -- chat copy, only when the reporter attached it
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
  kind       text not null check (kind in ('support', 'account', 'chat')),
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
