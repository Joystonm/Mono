-- ─────────────────────────────────────────────────────────────
-- Mono — Supabase schema
--
-- Run this once in the Supabase SQL editor (Dashboard → SQL →
-- New query → paste → Run). It creates:
--
--   * public.runs       — one research run
--   * public.companies  — what the agent learned about a company
--   * public.contacts   — the people it found, with verification
--   * row-level security so every row belongs to the user who
--     asked for the research
--   * the private "mono-files" storage bucket
--
-- Re-running it is safe: every statement is idempotent.
-- ─────────────────────────────────────────────────────────────

-- ── runs ─────────────────────────────────────────────────────
-- A run is one research job: a listing URL, a company website, and
-- the pipeline steps the agent reported along the way.
create table if not exists public.runs (
  id            text not null,
  user_id       uuid not null references auth.users(id) on delete cascade,
  session_id    text,
  job_url       text not null,
  job_path      text,
  company_url   text not null,
  company_id    text,
  company_name  text,
  status        text not null default 'queued'
                check (status in ('queued','running','completed','failed')),
  error         text,
  steps         jsonb not null default '[]'::jsonb,
  sample        boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (user_id, id)
);

-- ── companies ───────────────────────────────────────────────
-- The company profile. Lists and objects are jsonb so a new
-- research field never needs a migration.
create table if not exists public.companies (
  user_id         uuid not null references auth.users(id) on delete cascade,
  id              text not null,
  name            text not null,
  website         text,
  domain          text,
  description     text,
  industry        text,
  employee_count  text,
  headquarters    text,
  founded         text,
  funding         text,
  products        jsonb not null default '[]'::jsonb,
  tech_stack      jsonb not null default '[]'::jsonb,
  hiring_team     jsonb not null default '[]'::jsonb,
  news            jsonb not null default '[]'::jsonb,
  job_profile     jsonb,
  summary         text,
  notes           text,
  sources         jsonb not null default '[]'::jsonb,
  sample          boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  primary key (user_id, id)
);

-- ── contacts ─────────────────────────────────────────────────
-- The people. Verification and the signals behind it travel with
-- every row, so a recruiter can check the work.
create table if not exists public.contacts (
  user_id           uuid not null references auth.users(id) on delete cascade,
  id                text not null,
  company_id        text not null,
  name              text not null,
  title             text,
  email             text not null,
  department        text,
  location          text,
  linkedin          text,
  source_url        text,
  source_note       text,
  verification      text not null default 'unverified'
                    check (verification in ('verified','likely','unverified','invalid','role')),
  confidence        real not null default 0,
  signals           jsonb not null default '[]'::jsonb,
  poc_relevant      boolean not null default false,
  relevance_score   real,
  relevance_reason  text,
  sample            boolean not null default false,
  discovered_at     timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists contacts_company_idx on public.contacts (user_id, company_id);
create index if not exists contacts_email_idx    on public.contacts (user_id, email);
create index if not exists companies_domain_idx  on public.companies (user_id, domain);
create index if not exists runs_created_idx      on public.runs (user_id, created_at desc);

-- ── keep updated_at honest ───────────────────────────────────
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists runs_touch on public.runs;
create trigger runs_touch before update on public.runs
  for each row execute function public.touch_updated_at();

drop trigger if exists companies_touch on public.companies;
create trigger companies_touch before update on public.companies
  for each row execute function public.touch_updated_at();

-- ── row-level security ──────────────────────────────────────
-- Every table is private to the user who owns the row. The anon
-- key cannot read another account's research, and the service
-- role (the agent) can.
alter table public.runs      enable row level security;
alter table public.companies enable row level security;
alter table public.contacts  enable row level security;

drop policy if exists "own rows" on public.runs;
create policy "own rows" on public.runs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own rows" on public.companies;
create policy "own rows" on public.companies
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own rows" on public.contacts;
create policy "own rows" on public.contacts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ── storage ──────────────────────────────────────────────────
-- One private bucket. Objects live under "<user id>/jobs/…" for
-- uploaded job listings and "<user id>/exports/…" for saved CSV
-- snapshots. Nothing in it is public: the dashboard hands the
-- agent a short-lived signed URL instead.
insert into storage.buckets (id, name, public)
values ('mono-files', 'mono-files', false)
on conflict (id) do nothing;

drop policy if exists "own files" on storage.objects;
create policy "own files" on storage.objects
  for all
  using (bucket_id = 'mono-files' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'mono-files' and (storage.foldername(name))[1] = auth.uid()::text);
