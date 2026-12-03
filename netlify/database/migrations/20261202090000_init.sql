-- Mono's database on Netlify.
--
-- Netlify Database is Postgres, so the research is stored in the same shape
-- the Supabase schema uses: one row per company, one per contact, one per
-- run, every row owned by the account that asked for the research.
--
-- `user_id` is Mono's own account id — a UUID the app mints — rather than
-- Supabase's `auth.uid()`. Netlify has no auth provider of its own, so the
-- accounts table below is the identity: an email, a scrypt password hash
-- and nothing else.

create table if not exists accounts (
  id text primary key,
  email text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists runs (
  id text not null,
  user_id text not null,
  session_id text,
  job_url text not null,
  job_path text,
  company_url text not null,
  company_id text,
  company_name text,
  status text not null default 'queued',
  error text,
  steps jsonb not null default '[]'::jsonb,
  sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists companies (
  user_id text not null,
  id text not null,
  name text not null,
  website text,
  domain text,
  description text,
  industry text,
  employee_count text,
  headquarters text,
  founded text,
  funding text,
  products jsonb not null default '[]'::jsonb,
  tech_stack jsonb not null default '[]'::jsonb,
  hiring_team jsonb not null default '[]'::jsonb,
  news jsonb not null default '[]'::jsonb,
  job_profile jsonb,
  summary text,
  notes text,
  sources jsonb not null default '[]'::jsonb,
  sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists contacts (
  user_id text not null,
  id text not null,
  company_id text not null,
  name text not null,
  title text,
  email text not null,
  department text,
  location text,
  linkedin text,
  source_url text,
  source_note text,
  verification text not null default 'unverified',
  confidence real not null default 0,
  signals jsonb not null default '[]'::jsonb,
  poc_relevant boolean not null default false,
  relevance_score real,
  relevance_reason text,
  sample boolean not null default false,
  discovered_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists contacts_company_idx on contacts (user_id, company_id);
create index if not exists contacts_email_idx on contacts (user_id, email);
create index if not exists companies_domain_idx on companies (user_id, domain);
create index if not exists runs_user_idx on runs (user_id, created_at desc);
create index if not exists runs_status_idx on runs (status);
