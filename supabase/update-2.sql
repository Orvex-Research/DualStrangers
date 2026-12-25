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
