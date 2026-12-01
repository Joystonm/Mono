# Mono — company contact intelligence

Mono turns **a job listing URL + a company website** into a **verified contact directory** and a
**ranked list of the people most likely to hire for that role**.

It is built on [eve](https://eve.dev) — the filesystem-first framework for durable AI agents — and
the agents do the research for real: they fetch the listing, crawl the company site, search the
public web, extract email addresses, verify them against independent signals, and write the result
to disk. The product replays no fixtures: the only records that are not research output are the two
clearly-labelled sample companies in `seed/`, and a live run replaces them.

Mono runs in **two modes**. With no Supabase keys it is entirely local — the research is JSON on
disk, the accounts are Mono's own, and a fresh clone runs with `npm install && npm run dev`. With
Supabase keys it becomes a multi-user app: Supabase accounts, Postgres for the research, and a
private Storage bucket for uploaded job listings. Either way there is a sign-in, and every page
reads through one facade, so the two modes look and behave the same.

```
job listing URL ─┐
                 ├─► eve agent ─► job-analyst ─► company-researcher ─► contact-scout ─► poc-ranker ─► data/*.json ─► dashboard
company website ─┘                └─────────────── one research run, four specialists ───────────────┘
```

---

## Why this exists

Outbound recruiting starts with a person you cannot name. The job post says "Senior Backend
Engineer"; the company site says "we build payments infrastructure"; and the only address anyone
publishes is `jobs@`. Mono closes that gap: it works out *what the role needs*, *what the company
does*, *who works there*, *which of those people owns the hiring decision*, and *which of their
publicly listed email addresses actually exist*.

Every answer carries a source URL and a verification status, so a recruiter can check the work
before they send the first email.

---

## What the agents actually do

Mono runs **one research run** as a team of four eve subagents. The root agent owns the run; each
specialist is a separate agent with its own instructions and its own tool set.

### 1. `job-analyst`
Fetches the listing URL and turns it into a structured `JobProfile` — title, seniority, department,
location, employment type, responsibilities, requirements, skills, and **hiring signals** (the
titles of people who would plausibly be the hiring manager for this role).

### 2. `company-researcher`
Fetches and crawls the company website (homepage → about, team, leadership, contact, careers, press
pages, scored by keyword relevance), then supplements it with web search, Wikipedia and SEC EDGAR
full-text search. Output: a `CompanyProfile` — description, industry, headcount, HQ, founded,
funding, products, tech stack, hiring team, news — each fact paired with a source link.

### 3. `contact-scout`
Crawls the company site for addresses (including `name [at] domain [dot] com` obfuscation and
Cloudflare `mailto` encoding), pairs them with people found on team/leadership pages, and asks the
web for professionals at the company. Then it **verifies** every candidate address — see below.

### 4. `poc-ranker`
Scores each contact from 0–100 on how likely they are to be the hiring decision-maker for the
*specific* analysed role, and explains each score in one sentence. The top matches become the
company's **points of contact**.

The run then calls `save_research`, which writes `data/companies/<id>.json` and marks the run
complete. The dashboard reads those same files — there is no second source of truth.

---

## Verification semantics

Mono never guesses silently. Every address carries a status, a confidence (0–1), and the list of
signals that fired.

| Status | Meaning |
| --- | --- |
| `verified` | The exact address was observed on a public page Mono fetched, **and** the domain has a mail exchanger. |
| `likely` | Derived from a domain pattern that was confirmed elsewhere on the site, and the domain has MX/A records. |
| `unverified` | Derived, but nothing corroborated it. |
| `invalid` | Malformed, or the domain has no mail exchanger at all. |
| `role` | A shared team mailbox (`info@`, `hiring@`, `careers@`…) rather than a person. |

Signals are recorded verbatim — `public-page`, `mx`, `a-record`, `gravatar`, `github`, `pattern` —
so you can see exactly why an address was trusted.

Address derivation uses common corporate patterns (`first.last@`, `firstlast@`, `flast@`,
`first_last@`, `last.first@`, plus numeric variants) and a shared mailbox list, but a derived
address never scores as `verified` unless the domain is live **and** a pattern was corroborated.

---

## Features

- **Research runs** — paste two URLs, watch the four-stage pipeline progress live.
- **Company profiles** — description, industry, headcount, HQ, funding, tech stack, products,
  analysed role, hiring team, news, and the full list of source pages.
- **Contact directory** — name, title, department, email, location, verification status, signals,
  POC-fit score and reason, and a source link for every person.
- **Filter & search** — free-text search across every field, verification filter, department filter,
  points-of-contact-only toggle, company filter, sortable columns.
- **Saved companies** — every researched company persists; revisit and compare their directories.
- **Run history** — every run with its status, pipeline stage count, start time and duration.
- **CSV export** — 18 columns including verification, confidence, signals, POC flag, relevance score,
  source URL and a `Data source` column that separates live research from sample rows. Exports per
  company or for the whole directory.

---

## Design

The dashboard is built as **editorial print**, not as a SaaS template: paper background, ink text,
one oxblood accent, hairline rules instead of shadows, and mono type for anything numeric.

| Token | Value | Used for |
| --- | --- | --- |
| `--paper` | `#f4f1ea` | The page. |
| `--surface` | `#fbf9f4` | Cards and panels. |
| `--ink` | `#17160f` | Text, and the filled brand mark. |
| `--accent` | `#8a2b1c` | One accent: the primary action, a link on hover, a filled meter. |
| `--rule` | `#ded7c9` | Hairlines. Every separation on the page is a 1px rule. |

Three rules hold the system together:

1. **No shadows, no gradients, no rounded cards.** A card is a surface and a 1px border. A corner
   radius of 4px, never more. Elevation is expressed by the rule, not by a blur.
2. **Type does the work.** Inter for text, Newsreader for the masthead and the long reads, JetBrains
   Mono with tabular figures for every number — so the figures in a column line up like an index.
3. **Marks, not pills.** A verification status is a 6px square and an uppercase word. A chip is a
   hairline box. There are no tinted capsules and no pastel fills.

The result reads like a research desk: a masthead, a ledger of figures, ruled tables, and the
source of every claim one click away.

---

## Tech

- **[eve](https://eve.dev) v1.6** — agent orchestration, subagents, skills, tools.
- **Next.js 16 + React 19** — the dashboard (`apps/web`).
- **AI SDK v7** with an OpenAI-compatible provider — MiniMax by default, any gateway model via env.
- **Supabase** (optional) — Auth, Postgres and private Storage; off by default, on when the keys are set.
- **Zod v4** — tool argument schemas.
- **TypeScript 5.9**, shared types and the Postgres row mapping in `packages/mono-core`.

### Layout

```
mono/
├─ agent/                    # the eve agent
│  ├─ agent.ts               # root agent definition
│  ├─ instructions.md        # Mono's operating rules
│  ├─ skills/mono-pipeline.md
│  ├─ tools/                 # fetch_page, search_web, company_facts, crawl_company,
│  │                         # verify_email, save_research, record_progress, list_saved_companies
│  ├─ subagents/             # job-analyst, company-researcher, contact-scout, poc-ranker
│  └─ lib/                   # http, search, dns, verify, store, supabase, model
├─ apps/web/                 # the dashboard
│  ├─ app/                   # pages + API routes
│  ├─ components/            # UI
│  ├─ lib/mono/              # repository (the one way in), db, store, filter, csv, agent client
│  └─ lib/supabase/          # clients: browser, server, admin, storage, mode
├─ packages/mono-core/src/   # shared types and the Postgres row mapping
├─ supabase/schema.sql       # tables, RLS policies, storage bucket
├─ seed/                     # bundled sample dataset (clearly labelled in the UI)
└─ data/                     # research output (JSON, git-ignored except .gitkeep)
```

### The sample dataset

`seed/` ships with the repository so a fresh clone renders a complete dashboard instead of empty
states. It is **not** research output: every row taken from it is tagged and shown with a `Sample`
badge in the UI, and its CSV rows are written as `Data source = sample`. A live research run writes
to `data/` and always takes precedence over a sample record for the same company.

`data/` holds the output of the live runs, and the three runs described below are committed there.
A new run adds its own file to the same directory.

### What a live run looks like

A run is four agents doing real work, not a fixture replay. Three real runs have been run against
this codebase — the results below are what they found, and the run timeline of each is on its run
page:

| Run | Input | Result |
| --- | --- | --- |
| Ghost | `ghost.org/about` + `ghost.org` | Role traced to *Senior Security Engineer* on the Ghost careers site; company profiled from its own pages and the Ghost Foundation record; `evan@ghost.org` read verbatim from a public commit trailer and corroborated by `CODEOWNERS`, plus the published `security@` and `support@` team inboxes. |
| Sentry | a live `sentry.io/careers/…` posting for *Senior Software Engineer, Billing Platform* | Company profiled as Functional Software, Inc. (SF, 200+ people, $217M raised, Django/ClickHouse); 14 people discovered, 10 verified against MX and the page they were read on, 4 derived from the domain pattern and marked `likely` rather than `verified`. |
| Cursor | a live `cursor.com/careers/…` posting for *Community Operations Lead* | Profiled as Anysphere, Inc.; 7 contacts from 38 sources, led by the community-programme owner (95) and the community, students and hiring team inboxes. |

Those three runs are committed under `data/` — the directory the agent writes to — so a clone of the
repository shows the product working on real companies: real contacts, real verification signals,
real source links. The bundled `seed/` dataset is a smaller, clearly-labelled sample covering the
cases a live run has not; a live run always supersedes the sample for the same company.

**A run takes 5–15 minutes**, because it reads real pages: the listing, the company's own team and
about pages, search results, mail routing and Gravatar. The pipeline is deliberately bounded — the
scout stops at a dozen cited people or about twenty tool calls.

### The watchdog

A run that reads real pages can crawl, and a crawl that never saves is a crawl the user waits on
for nothing. So the dashboard watches the runs on disk: when a run has gone quiet for six minutes
without recording a step, the agent is told to stop discovering and save what it already has. Five
minutes later, if it still has not saved, the run is marked failed rather than left spinning
forever.

The check rides the dashboard's own polling, so it works in development and in production without a
background worker. The nudge it sends is the same one the run page's **Nudge the agent** button
sends, and like that button it is worth knowing about: the session id travels in the URL, because
eve rejects a request body carrying a field it does not know.

---

## Quickstart

**Requires Node ≥ 24** (eve's requirement).

If the machine's default node is older, the npm scripts find a Node 24 by themselves: `npm run
dev` prints the one it picked and runs everything under it. It looks in `MONO_NODE24`, in
`~/.local/node24`, and in the nvm-windows, fnm, nvm and Volta directories. Point `MONO_NODE24` at a
node 24 executable if it cannot find one.

```bash
npm install
```

### 1. Add a model key

Mono uses any OpenAI-compatible model. MiniMax works out of the box:

```bash
# .env.local
MINIMAX_API_KEY=your-minimax-key
MINIMAX_MODEL=MiniMax-M3.1-Flash
# optional: override the endpoint
MINIMAX_BASE_URL=https://api.minimax.io/v1
```

Or point at an AI Gateway model instead:

```bash
MONO_GATEWAY_MODEL=anthropic/claude-sonnet-4.6
```

A gateway id wins over a MiniMax key when both are set, so leave `MONO_GATEWAY_MODEL` empty
while you are using a MiniMax key.

### 2. Run it

```bash
npm run dev
```

`next dev apps/web` starts the dashboard **and** the eve agent together. Open
<http://localhost:3000>, **Create an account** (it takes an email and a password — the accounts are
Mono's own unless you configure Supabase), then paste a job listing URL and a company website and
press **Run research**.

The agent runs in the background; you can leave the page open and watch the pipeline timeline, or
come back to the run later — it is persisted.

The dashboard has five pages:

| Page | What it is for |
| --- | --- |
| `/` | Start a run, see the coverage totals, the highest-fit contacts and the saved companies. |
| `/companies` | Every researched company, searchable, with contacts / POCs / verified counts. |
| `/companies/:id` | The full company profile: facts, analysed role, ranked POCs, sources. |
| `/contacts` | The whole directory — search, filter, sort, export. |
| `/runs` | Every research run with its status, stages and duration. |

```bash
npm run build      # eve build + next build
npm run typecheck  # tsc --noEmit
npm run dev:agent  # the agent alone, on :4274
npm run smoke      # exercise the live research primitives (no LLM needed)
```

### Optional search providers

Mono always works with **zero search API keys** — it falls back to keyless web search (Bing, then
DuckDuckGo), direct site crawling, Wikipedia and SEC EDGAR. If you have keys, set any of these and
they are preferred automatically:

```bash
TAVILY_API_KEY=…
EXA_API_KEY=…
BRAVE_API_KEY=…
```

### Other environment variables

| Variable | Purpose |
| --- | --- |
| `MONO_DATA_DIR` | Where research JSON is written (default `<root>/data`). |
| `MONO_ROOT` | Explicit project root, if the layout is unusual. |
| `MONO_AGENT_URL` | Base URL of the eve agent (default: the port eve publishes in `.eve/next-dev-server.json`, then the dashboard's own origin, then `http://127.0.0.1:4274`). |
| `MONO_CONTEXT_WINDOW_TOKENS` | Tokens a conversation may use before eve compacts it (default `200000`). |
| `MONO_CONTACT_EMAIL` | Address identifying Mono to APIs and reference sites (used in the user agent). |

---

## Accounts, database and storage

Mono always has accounts. There are two backends for the same sign-in, and one interface above
them, so nothing in the product knows which is in play.

### Local accounts — no setup

With no Supabase keys, Mono signs people in itself:

- an email and a **scrypt** password hash in `data/accounts.json`;
- a session in an **httpOnly cookie**, `mono_session`, signed with HMAC-SHA256 — the key lives in
  `data/.session-secret` so a restart does not sign everybody out (`MONO_SESSION_SECRET` overrides
  it);
- each account's own research under `data/accounts/<id>/`, so two people on one machine never see
  each other's contacts.

Open <http://localhost:3000>, **Create an account**, and you are in. The research that ships with
the repository is waiting on the other side — six companies, real contacts, real sources.

### Supabase — Postgres and private storage

Supabase is **optional**. Add the keys and Mono becomes a multi-user product with a database.

#### 1. Create a project

At [supabase.com](https://supabase.com) → **New project**. Then **Project Settings → API** for the
keys, and **Project Settings → Auth → Sign In / Providers → Email** → enable **Email**.

#### 2. Run the schema

Open **SQL → New query**, paste `supabase/schema.sql` and run it. It creates three tables
(`runs`, `companies`, `contacts`), the row-level security policies that keep every row private to
the account that asked for the research, an `updated_at` trigger, and the private `mono-files`
storage bucket. It is idempotent — running it twice changes nothing.

#### 3. Fill in the keys

```bash
# .env.local
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_ANON_KEY=<anon key>
SUPABASE_SERVICE_ROLE_KEY=<service role key>   # server only — never ship this to a browser
SUPABASE_BUCKET=mono-files
```

#### 4. Run it

```bash
npm run dev
```

Open <http://localhost:3000>, **Create an account**, and Mono is yours alone: every run, company
and contact belongs to the account that asked for it.

### What changes in Supabase mode

| | Local mode | Supabase mode |
| --- | --- | --- |
| Accounts | Mono's own — `data/accounts.json`, scrypt | Supabase Auth |
| Session | `mono_session` cookie, HMAC-signed | Supabase session cookie, refreshed by the proxy |
| Research store | JSON under `data/`, per account | Postgres, one row per company / contact / run |
| Row ownership | the account's own directory | `auth.uid() = user_id`, enforced by RLS |
| Agent writes | `data/accounts/<id>/*.json` | the same files **and** the database (service role) |
| Job listing | a URL | a URL, or an uploaded `.txt` / `.md` / `.html` file |
| Share | — | **Share snapshot** stores the CSV and returns a 7-day link |
| Watchdog | the runs on disk | every active run, across accounts |
| Sample dataset | shown from `seed/` | imported on request — **Import the bundled research** |

Uploads go to a **private** bucket: the dashboard mints a signed URL and hands that to
the agent, so an uploaded listing is never a public file — the link is readable by one run and
expires the next day. The agent writes to Postgres itself, through the service role, so a run lands
even when nobody is watching the dashboard — ownership is taken from the run, never guessed.

**Share snapshot** writes the same CSV to the bucket and hands back a link that expires in a
week, so a directory can be sent to somebody who has no account. The object stays private: only
the signed link opens it, and the owner's id is the first folder in its path.

The service-role key is a secret: it belongs in `.env.local` and on the server, never in a
client component and never in the repository.

---

## HTTP API

Everything below `/api` except the sign-in routes needs a session cookie: a request without one
gets `401`.

| Method | Route | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/signup` | Create an account and start a session. Body: `{ email, password }`. |
| `POST` | `/api/auth/signin` | Start a session. Body: `{ email, password }`. |
| `POST` | `/api/auth/signout` | Sign out. |
| `POST` | `/api/research` | Start a run. Body: `{ jobUrl, companyUrl }` or `{ jobPath, companyUrl }`. Returns `{ runId, sessionId }`. |
| `POST` | `/api/job-listings` | Upload a listing. Multipart `file`; returns `{ path }`. |
| `GET` | `/api/runs/:runId` | Run status and pipeline timeline. |
| `POST` | `/api/runs/:runId/continue` | Send a follow-up message to a running session. |
| `GET` | `/api/companies` | All saved companies. |
| `GET` | `/api/companies/:id` | One company with its contacts. |
| `GET` | `/api/companies/:id/contacts` | One company's contacts. |
| `GET` | `/api/companies/:id/export` | That company's contacts as CSV. |
| `POST` | `/api/exports` | Freeze one company's directory and return a 7-day signed link to it. |
| `GET` | `/api/contacts` | Every contact. Supports `q`, `department`, `verification`, `poc`, `company`, and `format=csv`. |
| `POST` | `/api/import` | Copy the bundled research into the signed-in account (Supabase mode). |

---

## Research principles

Mono is built to be *checkable*, not impressive:

1. **Public sources only.** Listed team pages, press pages, filings, public profiles, search
   results. Mono never guesses an address into existence.
2. **Every fact carries its source.** Each contact and each company fact links back to the page it
   came from.
3. **Verify before saving.** An address is only saved with a status and the signals behind it.
4. **No invented people.** If a company publishes no named staff, Mono reports no named staff.
5. **Shared mailboxes are not people.** They are listed separately and marked `role`.

---

## Built for the eve challenge

This project was built for the [eve builder challenge](https://eve.dev/challenge) — it uses eve
for agent orchestration and research workflows end to end, the agents perform real research rather
than replaying fixtures, and the dashboard is a functional end-to-end product rather than a mock.

**Requirements**

- Node ≥ 24 (eve requirement).
- A model key (`MINIMAX_API_KEY` or a gateway model) for the LLM steps. The research primitives —
  fetching, crawling, searching, DNS, verification — need no keys.
- Internet access for live research.

## License

Apache-2.0
