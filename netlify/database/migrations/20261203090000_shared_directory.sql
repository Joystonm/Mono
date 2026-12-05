-- The shared directory.
--
-- Mono's company directory is shared: a company researched by one account is
-- on file for every account, so nobody has to research it twice. That means
-- one row per company rather than one row per account.
--
-- `user_id` stays on the row as attribution — whose research is on file —
-- and the runs keep their own owner, because a run belongs to the account
-- that started it.

-- Keep the freshest copy of a company that was researched more than once.
delete from companies a
using companies b
where a.id = b.id
  and (a.updated_at, coalesce(a.user_id, '')) < (b.updated_at, coalesce(b.user_id, ''));

-- Keep the freshest copy of a contact that was found more than once.
delete from contacts a
using contacts b
where a.id = b.id
  and (a.discovered_at, coalesce(a.user_id, '')) < (b.discovered_at, coalesce(b.user_id, ''));

-- One row per company, one row per contact. The primary key goes first:
-- Postgres refuses to drop the NOT NULL on a column that is part of a
-- primary key, because the key implies it.
alter table companies drop constraint if exists companies_pkey;
alter table contacts drop constraint if exists contacts_pkey;

-- The attribution is allowed to be unknown: research that was imported, or
-- that was run before accounts existed, has no owner.
alter table companies alter column user_id drop not null;
alter table contacts alter column user_id drop not null;

alter table companies add primary key (id);
alter table contacts add primary key (id);

-- The indexes follow the new shape: the directory is read by company and by
-- domain, not by account, and the freshness sweep reads by age.
drop index if exists contacts_company_idx;
create index if not exists contacts_company_idx on contacts (company_id);

drop index if exists contacts_email_idx;
create index if not exists contacts_email_idx on contacts (email);

drop index if exists companies_domain_idx;
create index if not exists companies_domain_idx on companies (domain);

create index if not exists companies_updated_idx on companies (updated_at);
create index if not exists runs_created_idx on runs (created_at);
