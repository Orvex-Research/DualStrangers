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
