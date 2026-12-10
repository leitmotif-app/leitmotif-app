-- Leitmotif Supabase Schema & RLS Policies
-- Paste this entire file into Supabase Dashboard -> SQL Editor and run once.

-- 1. Private schema for internal triggers (not exposed via PostgREST Data API)
create schema if not exists private;

-- 2. Public user profiles (ready for future leaderboards; contains no email/PII)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text,
  avatar_url text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format check (
    is_admin = true
    or username is null
    or (char_length(username) between 3 and 20 and username ~ '^[a-zA-Z0-9_-]+$')
  )
);

-- Case-insensitive unique usernames
create unique index if not exists profiles_username_lower_unique
  on public.profiles (lower(username))
  where username is not null;

-- 3. Private per-user synced settings & practice mastery
create table if not exists public.user_sync_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  global_prefs jsonb not null default '{}'::jsonb,
  song_settings jsonb not null default '{}'::jsonb,
  bar_mastery jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 4. Triggers (updated_at + auto-create profile on signup)
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

drop trigger if exists user_sync_data_set_updated_at on public.user_sync_data;
create trigger user_sync_data_set_updated_at
  before update on public.user_sync_data
  for each row execute function private.set_updated_at();

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- 5. Grants & Row Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.user_sync_data enable row level security;

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant insert (id, username, avatar_url) on public.profiles to authenticated;
grant update (username, avatar_url) on public.profiles to authenticated;

revoke all on public.user_sync_data from anon, authenticated;
grant select, insert, update, delete on public.user_sync_data to authenticated;

-- profiles policies
drop policy if exists "profiles_select_public" on public.profiles;
create policy "profiles_select_public"
  on public.profiles
  for select
  to anon, authenticated
  using (true);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- user_sync_data policies (strictly private per user)
drop policy if exists "user_sync_data_select_own" on public.user_sync_data;
create policy "user_sync_data_select_own"
  on public.user_sync_data
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "user_sync_data_insert_own" on public.user_sync_data;
create policy "user_sync_data_insert_own"
  on public.user_sync_data
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_sync_data_update_own" on public.user_sync_data;
create policy "user_sync_data_update_own"
  on public.user_sync_data
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_sync_data_delete_own" on public.user_sync_data;
create policy "user_sync_data_delete_own"
  on public.user_sync_data
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- Note for future currency & leaderboard tables:
-- Keep currency/scores in separate tables with SELECT-only RLS for clients,
-- and perform mutations via Edge Functions or validated RPCs so users cannot
-- modify their own balance or score from browser DevTools.
