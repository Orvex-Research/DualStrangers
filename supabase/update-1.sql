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
