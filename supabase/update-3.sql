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
