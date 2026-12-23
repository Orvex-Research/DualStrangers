// Tests run against a LOCAL Supabase stack only (see docs/TESTING.md).
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

export const URL_ = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
export const KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
const SECRET = process.env.SUPABASE_SECRET_KEY;
const DB = process.env.DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
if (!/127\.0\.0\.1|localhost/.test(URL_ + DB)) throw new Error('Refusing to run tests against a hosted project.');
if (!KEY || !SECRET) throw new Error('Set SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY from "supabase status".');

export const sql = q => execFileSync('psql', [DB, '-v', 'ON_ERROR_STOP=1', '-Atqc', q], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
export const client = (headers = {}) => createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers } });
export const service = createClient(URL_, SECRET, { auth: { persistSession: false } });
export const uuid = () => crypto.randomUUID();
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function rpc(c, name, args) {
  const { data, error } = await c.rpc(name, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data;
}
export const fails = (promise, code) => assert.rejects(promise, e => { assert.match(e.message, code instanceof RegExp ? code : new RegExp(`^${code}$`)); return true; });

export async function guest({ name = 'Tester', gender = 'male', age = 25, headers, onboard = true } = {}) {
  const c = client(headers);
  const { data, error } = await c.auth.signInAnonymously();
  if (error) throw error;
  c.uid = data.user.id;
  c.tab = uuid();
  await rpc(c, 'enter');
  if (onboard) await rpc(c, 'update_profile', { p_name: name, p_gender: gender, p_age: age, p_bio: '', p_adult: true });
  c.search = (seeking = 'any', mode = 'video') => rpc(c, 'start_search', { p_mode: mode, p_seeking: seeking, p_client: c.tab });
  c.poll = () => rpc(c, 'poll_search', { p_client: c.tab });
  return c;
}
export async function account(email, password = 'correct-horse-9') {
  const { data, error } = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  return { id: data.user.id, email, password };
}
export async function login({ email, password }) {
  const c = client();
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
  c.uid = data.user.id;
  return c;
}
export function reset() {
  sql(`delete from auth.users; delete from public.video_sessions; delete from public.conversations; delete from public.reports; delete from public.admin_audit_logs;
       delete from public.country_blocks; delete from public.country_block_attempts; delete from private.rate_limits; delete from public.gender_options where code not in ('male','female','other');
       update public.gender_options set label = initcap(code), sort_order = case code when 'male' then 10 when 'female' then 20 else 30 end, enabled = true, queue_enabled = true, seek_enabled = true;
       update public.platform_settings set value = 'false' where key in ('maintenance_mode','country_blocking_enabled','block_unknown_country','prefer_opposite_gender','relay_only','turn_edge_function');
       update public.platform_settings set value = 'true' where key in ('any_matching_enabled','video_enabled','text_enabled');
       update public.platform_settings set value = '5' where key = 'auto_suspend_reports';
       update public.platform_settings set value = '30' where key in ('skip_cooldown_minutes','priority_wait_seconds');`);
}
