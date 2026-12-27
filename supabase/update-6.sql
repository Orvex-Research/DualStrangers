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
