-- Bridge — Supabase schema
-- Run this in the Supabase SQL editor (or with a Postgres client) once.
-- The game server uses the service-role key, which bypasses RLS. Client-side
-- policies below only expose a signed-in player's own data. The public player
-- directory is served by the game server, never directly by these policies.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  display_name text not null,
  avatar_seed text not null default encode(gen_random_bytes(6), 'hex'),
  rating integer not null default 1000,
  games_rated integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[a-z0-9_]{1,20}$'),
  constraint profiles_rating_floor check (rating >= 0)
);

create index if not exists profiles_rating_idx on public.profiles (rating desc);
create index if not exists profiles_updated_at_idx on public.profiles (updated_at desc);

-- The friends system is gone. Every profile is public through the server API.
drop table if exists public.friendships cascade;

-- ---------------------------------------------------------------------------
-- Rated games and Elo history
-- ---------------------------------------------------------------------------
create table if not exists public.games (
  id text primary key,
  mode text not null check (mode in ('chicago', 'rubber', 'single')),
  scores jsonb not null,
  winner text,
  player_ids uuid[] not null default '{}',
  rating_deltas jsonb not null default '{}',
  played_at timestamptz not null default now()
);

create index if not exists games_played_at_idx on public.games (played_at desc);
create index if not exists games_player_ids_idx on public.games using gin (player_ids);

-- ---------------------------------------------------------------------------
-- Achievements
-- ---------------------------------------------------------------------------
create table if not exists public.user_achievements (
  user_id uuid not null references public.profiles(id) on delete cascade,
  code text not null,
  earned_at timestamptz not null default now(),
  primary key (user_id, code)
);

create index if not exists user_achievements_user_idx on public.user_achievements (user_id);

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.games enable row level security;
alter table public.user_achievements enable row level security;

drop policy if exists "profiles self read" on public.profiles;
create policy "profiles self read" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles self update" on public.profiles;
create policy "profiles self update" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "games participant read" on public.games;
create policy "games participant read" on public.games
  for select using (auth.uid() = any (player_ids));

drop policy if exists "achievements self read" on public.user_achievements;
create policy "achievements self read" on public.user_achievements
  for select using (auth.uid() = user_id);

-- The application server connects with the service role and writes all
-- profiles, games, and achievements. No client-side write policies are needed
-- beyond the profile policies above.
grant usage on schema public to anon, authenticated, service_role;

grant select on public.profiles to authenticated;
grant update (display_name, username, avatar_seed) on public.profiles to authenticated;

grant select on public.games to authenticated;
grant select on public.user_achievements to authenticated;

grant all privileges on public.profiles, public.games, public.user_achievements to service_role;
grant all privileges on all sequences in schema public to service_role;
