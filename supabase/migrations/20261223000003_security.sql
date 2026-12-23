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

-- Site logo, icon and sharing picture. Served through /brand/… on the website.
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
