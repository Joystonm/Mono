-- The contacts belong to the account that found them.
--
-- The directory of companies is shared: a company one account researched is
-- on file for every account, so nobody has to research it twice. The people
-- found for it are not shared — they are the output of one account's
-- research, and they stay with that account.
--
-- So a contact is one row per account: two accounts can hold the same person
-- without overwriting each other, and the directory reads the company without
-- handing out everybody's contacts.

-- A contact with no owner belongs to nobody, so there is nowhere to keep it.
delete from contacts where user_id is null;

-- The primary key goes first: Postgres refuses to drop the NOT NULL on a
-- column that is part of a primary key, because the key implies it.
alter table contacts drop constraint if exists contacts_pkey;

alter table contacts alter column user_id set not null;

alter table contacts add primary key (user_id, id);

-- The indexes follow the new shape: the contacts are read by account, and by
-- account and company.
drop index if exists contacts_company_idx;
create index if not exists contacts_company_idx on contacts (user_id, company_id);

drop index if exists contacts_email_idx;
create index if not exists contacts_email_idx on contacts (user_id, email);
