-- CIRCUITX — Supabase database schema (Part 2)
--
-- Run this in the Supabase SQL editor to provision the tables.
-- The Next.js client uses LocalStorage as a fallback when these env vars
-- are not set:
--   NEXT_PUBLIC_SUPABASE_URL
--   NEXT_PUBLIC_SUPABASE_ANON_KEY
--
-- Row Level Security is enabled on every table; users can only see their
-- own rows.

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text,
  university  text,
  department  text,
  semester    text,
  created_at  timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Profiles are readable by their owner"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Profiles are updatable by their owner"
  on public.profiles for update
  using (auth.uid() = id);

create policy "Profiles are insertable by their owner"
  on public.profiles for insert
  with check (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- circuits
-- ---------------------------------------------------------------------------
create table if not exists public.circuits (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  name         text not null,
  description  text,
  circuit_data jsonb not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

alter table public.circuits enable row level security;

create policy "Circuits are readable by their owner"
  on public.circuits for select using (auth.uid() = user_id);

create policy "Circuits are insertable by their owner"
  on public.circuits for insert with check (auth.uid() = user_id);

create policy "Circuits are updatable by their owner"
  on public.circuits for update using (auth.uid() = user_id);

create policy "Circuits are deletable by their owner"
  on public.circuits for delete using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- circuit_components (denormalised for query convenience)
-- ---------------------------------------------------------------------------
create table if not exists public.circuit_components (
  id             uuid primary key default gen_random_uuid(),
  circuit_id     uuid not null references public.circuits(id) on delete cascade,
  component_type text not null,
  label          text,
  value          numeric,
  properties     jsonb,
  position       jsonb,
  terminals      jsonb
);

alter table public.circuit_components enable row level security;

create policy "Components readable via circuit ownership"
  on public.circuit_components for select
  using (exists (
    select 1 from public.circuits c
    where c.id = circuit_id and c.user_id = auth.uid()
  ));

create policy "Components writable via circuit ownership"
  on public.circuit_components for all
  using (exists (
    select 1 from public.circuits c
    where c.id = circuit_id and c.user_id = auth.uid()
  ));

-- ---------------------------------------------------------------------------
-- circuit_connections
-- ---------------------------------------------------------------------------
create table if not exists public.circuit_connections (
  id              uuid primary key default gen_random_uuid(),
  circuit_id      uuid not null references public.circuits(id) on delete cascade,
  source_terminal jsonb not null,
  target_terminal jsonb not null,
  connection_type text default 'wire'
);

alter table public.circuit_connections enable row level security;

create policy "Connections readable via circuit ownership"
  on public.circuit_connections for select
  using (exists (
    select 1 from public.circuits c
    where c.id = circuit_id and c.user_id = auth.uid()
  ));

create policy "Connections writable via circuit ownership"
  on public.circuit_connections for all
  using (exists (
    select 1 from public.circuits c
    where c.id = circuit_id and c.user_id = auth.uid()
  ));

-- ---------------------------------------------------------------------------
-- analysis_sessions
-- ---------------------------------------------------------------------------
create table if not exists public.analysis_sessions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  circuit_id      uuid references public.circuits(id) on delete set null,
  analysis_method text not null,
  status          text not null default 'in_progress',
  created_at      timestamptz not null default now()
);

alter table public.analysis_sessions enable row level security;

create policy "Sessions readable by owner"
  on public.analysis_sessions for select using (auth.uid() = user_id);

create policy "Sessions insertable by owner"
  on public.analysis_sessions for insert with check (auth.uid() = user_id);

create policy "Sessions updatable by owner"
  on public.analysis_sessions for update using (auth.uid() = user_id);

create policy "Sessions deletable by owner"
  on public.analysis_sessions for delete using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- analysis_results
-- ---------------------------------------------------------------------------
create table if not exists public.analysis_results (
  id                 uuid primary key default gen_random_uuid(),
  session_id         uuid not null references public.analysis_sessions(id) on delete cascade,
  result_data        jsonb not null,
  verification_data  jsonb,
  created_at         timestamptz not null default now()
);

alter table public.analysis_results enable row level security;

create policy "Results readable via session ownership"
  on public.analysis_results for select
  using (exists (
    select 1 from public.analysis_sessions s
    where s.id = session_id and s.user_id = auth.uid()
  ));

create policy "Results insertable via session ownership"
  on public.analysis_results for insert
  with check (exists (
    select 1 from public.analysis_sessions s
    where s.id = session_id and s.user_id = auth.uid()
  ));

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists circuits_touch_updated_at on public.circuits;
create trigger circuits_touch_updated_at
  before update on public.circuits
  for each row execute function public.touch_updated_at();
