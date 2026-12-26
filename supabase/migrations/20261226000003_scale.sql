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
