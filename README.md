# Mono — company contact intelligence

Mono turns **a job listing URL + a company website** into a **verified contact directory** and a
**ranked list of the people most likely to hire for that role**.

The agents do the research for real: they fetch the listing, crawl the company site, search the
public web, extract email addresses, verify them against independent signals, and write the result
to the database. The product replays no fixtures — the only records that are not research output
are the clearly-labelled sample companies, and a live run replaces them.

Mono is a **Netlify Unwrapped 2026** entry, and it runs entirely on Netlify — entered with
**Netlify Server** as the primitive, with the rest of the platform doing the rest of the work:

- **Netlify Server** — the Next.js app and its fourteen API routes, the research pipeline as a
  **background function**, the daily freshness sweep as a **scheduled function**, and the request
  gate at the **Edge**. One build, one deployable: no servers to provision, no containers to keep
  alive, no cron to set up.
- **Netlify AI Gateway** — every model call in the research pipeline goes through the gateway, so
  the reasoning layer can be Anthropic, OpenAI, Gemini or MiniMax without a line of code changing.
- **Netlify Database** — the research runs, the companies and the contacts live in the Postgres
  that Netlify provisions for the site, with the schema applied on deploy.

```
job listing URL ─┐
                 ├─► research pipeline ─► job-analyst ─► company-researcher ─► contact-scout ─► poc-ranker ─► Postgres ─► dashboard
company website ─┘                      └─────────────── one run, four specialists ───────────────┘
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

One research run is a team of four specialists. Each one has its own instructions and its own tool
set, and each one calls the model through the **Netlify AI Gateway**.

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
web for professionals at the company. Company sites often list names and titles but publish no
address at all, so the scout also reads **public GitHub commit metadata** — the author, the
committer and the `Co-authored-by:` trailers — where a developer's professional address is printed
next to their name, and the commit page is the source. Then it **verifies** every candidate
address — see below.

### 4. `poc-ranker`
Scores each contact from 0–100 on how likely they are to be the hiring decision-maker for the
*specific* analysed role, and explains each score in one sentence. The top matches become the
company's **points of contact**.

The run then saves the research: one row per company, one row per contact, one row for the run
itself. The dashboard reads those same rows — there is no second source of truth.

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
- **A shared directory** — the company list is public to every signed-in account: a company one
  person researched is on file for the next, so nobody pays for the same search twice. The people
  found for it stay with the account that found them: the Contacts and Runs sections are yours
  alone.
- **Fresh by construction** — research older than the freshness window (a month by default) is
  deleted rather than shown, and the directory only ever holds contacts worth emailing.
- **Saved companies** — every researched company persists; revisit and compare their directories.
- **Run history** — your own runs, each with its status, pipeline stage count, start time and duration.
- **CSV export** — 18 columns including verification, confidence, signals, POC flag, relevance score,
  source URL and a `Data source` column that separates live research from sample rows. Exports per
  company or for your own directory.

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

- **Next.js 16 + React 19** — the dashboard, at the root of the repository, on Netlify's server
  runtime (`output: "standalone"` when it deploys). Every page is server-rendered and reads the
  store on the request, so the directory is never a stale snapshot.
- **Netlify AI Gateway** — the reasoning layer for every specialist (Anthropic, OpenAI, Gemini,
  MiniMax via OpenRouter), with MiniMax as the local fallback.
- **Netlify Database** — Postgres for the research: the companies, the contacts and the runs, with
  the migrations in `netlify/database/migrations` applied on deploy.
- **Netlify Functions** — a background function runs the research pipeline (up to 15 minutes), a
  scheduled one sweeps stale research out of the shared directory, and the handlers behind `/api`
  are serverless functions on the same runtime.
- **Netlify Edge Functions** — `proxy.ts` runs at the Edge: it refreshes the session and turns
  signed-out visitors away before a request reaches a function.
- **AI SDK v7** with an OpenAI-compatible provider, and **Zod v4** for tool argument schemas.
- **Supabase** (optional) — the sign-in. Set its keys next to the Netlify Database and the
  research stays in Netlify's Postgres while the accounts are Supabase's.
- **TypeScript 5.9**, shared types and the Postgres row mapping in `packages/mono-core`.

### The Netlify surface

One repository, one build, one deployable. Everything below runs on Netlify:

| Feature | Where | What it does here |
| --- | --- | --- |
| **Server — Next.js runtime** | `next.config.ts`, `netlify.toml` | `output: "standalone"` when `process.env.NETLIFY` is set, so the app and its API routes are serverless functions. Framework detection finds the app at the repository root, so there is no plugin block to get wrong. |
| **Background Functions** | `netlify/functions/mono-research.ts` | The research pipeline, with the fifteen-minute limit a run that reads real pages needs. `/api/research` dispatches to `/.netlify/functions/mono-research` and hands the browser its run id at once. |
| **Scheduled Functions** | `netlify/functions/mono-purge.ts` | The freshness sweep, at 04:17 every day. |
| **Edge Functions** | `proxy.ts` | The request gate: session refresh, and the redirect to `/login` for a signed-out visitor. `/api` and `/.netlify` are exempt, so the background function's own path is not gated. |
| **AI Gateway** | `lib/research/model.ts` | Every model call, through one endpoint fronting Anthropic, OpenAI, Gemini and MiniMax. The model id is a deployment setting (`MONO_MODEL`), not a hard-coded choice. |
| **Database** | `lib/netlify/db.ts` | Postgres through `@netlify/database` and `NETLIFY_DB_URL`: accounts, runs, companies, contacts. `NETLIFY_DB_URL` being present is the switch between the database and the local file store. |
| **Database migrations** | `netlify/database/migrations/` | Three migrations, applied by the platform on deploy. |
| **Build environment** | `netlify.toml` | Node 22, `NEXT_TELEMETRY_DISABLED`, `npm run build`, publish `.next`. The functions are bundled with esbuild, with the Postgres client and its driver kept external because they load optional pieces at runtime that a bundler cannot follow. |
| **Injected environment** | the deployment | The platform injects `NETLIFY`, `NETLIFY_DB_URL`, `NETLIFY_AI_GATEWAY_URL` and `NETLIFY_AI_GATEWAY_KEY`; `MONO_SESSION_SECRET`, `MONO_FUNCTION_SECRET`, `MONO_MODEL` and `MONO_RESEARCH_TTL_DAYS` are the site's own. |

### Layout

The Next.js app is at the root of the repository, where Netlify's framework detection finds it —
so there is no plugin configuration and no base directory to get wrong.

```
mono/
├─ app/                         # the dashboard: pages + API routes
├─ components/                  # UI
├─ lib/
│  ├─ auth/                     # who is signed in, whichever backend answers it
│  ├─ mono/                     # repository (the one way in), store, mode, bundled, filter, csv
│  ├─ netlify/                  # database client, account book, mode detection
│  ├─ research/                 # the pipeline: http, crawl, search, dns, verify, tools, prompts
│  └─ supabase/                 # the Supabase clients (sign-in)
├─ netlify/
│  ├─ functions/mono-research.ts # the background function that runs a research run
│  ├─ functions/mono-purge.ts    # the daily sweep that removes stale research
│  └─ database/migrations/       # the Postgres schema, applied on deploy
├─ packages/mono-core/src/       # shared types and the Postgres row mapping
├─ scripts/                      # build bundling, the research smoke test
├─ seed/                         # bundled sample dataset (clearly labelled in the UI)
└─ data/                         # the local research store (files mode)
```

### Where a run happens

| | Local | Netlify |
| --- | --- | --- |
| The pipeline runs | in-process, fire-and-forget | `netlify/functions/mono-research.ts`, a **background function** |
| The store | JSON under `data/` | Postgres (Netlify Database) |
| The model | MiniMax, with your own key | Netlify AI Gateway |

The background function is what makes a real run possible on Netlify: an ordinary function is
capped at ten seconds, and a run that reads real pages needs five to fifteen minutes. The dashboard
invokes it over the site's own origin at `/.netlify/functions/mono-research`, guarded by
`MONO_FUNCTION_SECRET`.

---

## Quickstart (local)

**Requires Node ≥ 22.**

```bash
npm install
```

### 1. Add a model key

Locally Mono talks to MiniMax, which speaks the OpenAI-compatible protocol:

```bash
# .env.local
MINIMAX_API_KEY=your-minimax-key
MINIMAX_MODEL=MiniMax-M3.1-Flash
# optional: override the endpoint
MINIMAX_BASE_URL=https://api.minimax.io/v1
```

You can also point at any OpenAI-compatible endpoint you already pay for:

```bash
MONO_PROVIDER=byo
OPENAI_BASE_URL=https://your-endpoint/v1
OPENAI_API_KEY=your-key
OPENAI_MODEL=your-model
```

### 2. Run it

```bash
npm run dev
```

`npm run dev` starts the dashboard. Open <http://localhost:3000>, **Create an account** (an
email and a password — the accounts are Mono's own unless you configure Supabase for the
sign-in), then paste a job listing URL and a company website and press **Run research**.

The run happens in the background; leave the page open and watch the pipeline timeline, or come
back to the run later — it is persisted.

The dashboard has five pages:

| Page | What it is for |
| --- | --- |
| `/` | Start a run, see the coverage totals, the highest-fit contacts and the saved companies. |
| `/companies` | Every researched company, searchable, with contacts / POCs / verified counts. |
| `/companies/:id` | The full company profile: facts, analysed role, ranked POCs, sources. |
| `/contacts` | The whole directory — search, filter, sort, export. |
| `/runs` | Every research run with its status, stages and duration. |

```bash
npm run build      # bundle the shipped research, then next build
npm run typecheck  # tsc --noEmit, both projects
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

### Environment variables

| Variable | Purpose |
| --- | --- |
| `MONO_MODEL` | The model id to use. On Netlify this is a gateway id: `claude-sonnet-5-5`, `gpt-4.1-mini`, or `minimax/minimax-m3.1-flash`. |
| `MONO_PROVIDER` | Force a route: `gateway`, `minimax` or `byo`. Detected automatically when unset. |
| `MONO_SESSION_SECRET` | Signs the session cookie. **Required on a deployment**: with no writable filesystem the key is otherwise kept in memory per instance, so a session neither survives a restart nor travels between instances. |
| `MONO_FUNCTION_SECRET` | Authenticates the call from the dashboard to the background function. |
| `MONO_DATA_DIR` | Where research JSON is written in files mode (default `<root>/data`). |
| `MONO_CONTACT_EMAIL` | Address identifying Mono to APIs and reference sites (used in the user agent). |
| `MONO_SMTP_CHECK` | Set to `1` to check whether a mail server accepts an address. |
| `MONO_RESEARCH_TTL_DAYS` | How long research stays in the shared directory, in days (default `30`). Older research is deleted, not shown. |

---

## Deploying to Netlify

### 1. Connect the repository

Netlify → **Add new site** → **Import an existing project** → pick the repository. The build
settings are already in `netlify.toml`:

```toml
[build]
  command = "npm run build"
  publish = ".next"
```

There is no plugin block: the Next.js app is at the root of the repository, which is where
Netlify's framework detection looks for it, so the build needs nothing configured by hand. Node 22
is set for the build. The first production deploy is also what activates the **AI Gateway**, so the
site has to be deployed at least once before the gateway will answer.

### 2. Attach a database

Netlify provisions a Postgres for the site when `@netlify/database` is a dependency — it is — and
injects `NETLIFY_DB_URL` into the runtime. The migrations in `netlify/database/migrations` create
the `accounts`, `runs`, `companies` and `contacts` tables and then set the ownership: the company
directory is shared (one row per company, `user_id` kept only as attribution), while a contact and
a run belong to the account that found or started them. All of them are applied on deploy.

To work on it locally:

```bash
npx netlify database init
```

### 3. Set the two secrets

In **Site configuration → Environment variables**:

| Variable | Value |
| --- | --- |
| `MONO_SESSION_SECRET` | any long random string — it signs the session cookie |
| `MONO_FUNCTION_SECRET` | any long random string — it authenticates the background function call |
| `MONO_MODEL` | optional — the gateway model, e.g. `claude-sonnet-5-5` or `minimax/minimax-m3.1-flash` |

The AI Gateway and the database both need a **credit-based Netlify plan**; neither is available on the
free tier.

Do **not** set `OPENAI_BASE_URL` or `OPENAI_API_KEY`: Netlify injects its own gateway pair, and a
key you set yourself would take priority over the gateway.

**Supabase is optional, and only for the sign-in.** Set `SUPABASE_URL` and `SUPABASE_ANON_KEY`
and Mono signs accounts in with Supabase Auth while the research still lives in the Netlify
Database — the store and the identity are decided separately. Leave them unset and Mono keeps its
own accounts in the `accounts` table instead. Either way the Netlify Database is what holds the
research — the store, inside a product that runs on Netlify Server.

### 4. Deploy and use it

Open the site, **Create an account** (it is a row in the `accounts` table), paste a job listing URL
and a company website, and press **Run research**. The run goes to the background function; the
dashboard polls for it.

The research that ships with the repository is bundled at build time into
`lib/mono/bundled.json`, so a fresh deployment opens with a populated dashboard rather
than empty states. A live run for the same company supersedes the bundled one.

The directory of companies is shared: the company list every signed-in account sees includes
research run by other accounts, so the second person to look for a company starts from the first
person's findings. The people found for a company are not shared — they belong to the account
whose research found them, so the Contacts and Runs sections list only your own work. The research
that ships with the repository is published with its companies, and its run history is not shown to
anyone.

Two things keep the directory fresh. The pipeline runs a sweep after every research run, and a
scheduled Netlify function (`mono-purge`, once a day) runs the same sweep: research older than
`MONO_RESEARCH_TTL_DAYS` — a month by default — is deleted, along with its contacts and its
expired runs. The scheduled function needs a plan that allows cron; the pipeline's own sweep
runs either way.

---

## The store and the identity are two questions

Mono answers two separate questions about state, and they are decided separately:

- **Where the research lives** — the store. Chosen by `lib/mono/mode.ts`.
- **Who is signed in** — the identity. Chosen by `lib/auth/user.ts`.

Every page reads through one facade (`lib/mono/repository.ts`), so nothing in the product knows
which is in play.

### The store

| | Files mode | Netlify mode | Supabase mode |
| --- | --- | --- | --- |
| When | no database configured | `NETLIFY_DB_URL` is set | the service-role key is set as well, and there is no Netlify database |
| Research | JSON under `data/` | Postgres — one row per company / contact / run | Postgres, one row per company / contact / run |
| Row ownership | the shared tier plus the account's own tier | companies **shared** — one row per company, `user_id` is attribution; contacts and runs per account | companies **shared**; contacts and runs per account |
| Shipped research | read from `data/` and `seed/` | bundled into `bundled.json` at build time | imported on request — **Import the bundled research** |
| Share | — | — | **Share snapshot** stores the CSV and returns a 7-day link |

**Files mode** is the zero-configuration default: `npm install && npm run dev` gives the whole
dashboard with no keys at all — the store, the account book, the pages, the run history. A research
*run* needs one model route, which locally is `MINIMAX_API_KEY` and on Netlify is the gateway, which
the platform provides. The session key lives in `data/.session-secret`, so a restart does not sign
everybody out.

**Netlify mode** is the deployed one. The research is rows in the Postgres Netlify provisions, and
a deployment has no writable filesystem — so the session key is kept in memory unless
`MONO_SESSION_SECRET` is set.

**Supabase mode** is the research store only when there is no Netlify database to use *and* the
project has been given the service-role key — the key Mono reads and writes those rows with. The two
auth keys alone never move the research: they make Supabase the sign-in and leave the research where
it is. It also brings a private Storage bucket for uploaded job listings.

### The identity

| | Supabase Auth | Netlify Database | Mono's own |
| --- | --- | --- | --- |
| When | `SUPABASE_URL` + `SUPABASE_ANON_KEY` are set | no Supabase, and a Netlify database | neither |
| Accounts | Supabase's users | the `accounts` table | `data/accounts.json`, scrypt |
| Session | Supabase session, refreshed by the proxy | `mono_session` cookie, HMAC-SHA256 signed | the same cookie |
| Sign-up | a row in `auth.users` | a row in `accounts` | a row in `accounts.json` |

Supabase is preferred when its keys are present, so a deployment can sign in with Supabase while
the research stays in the Netlify Database. The two never have to agree: the Netlify tables keep
`user_id` as text, so a Supabase uuid is stored as-is, with no foreign key to reconcile.

The service-role key, where Supabase is used, is a secret: it belongs in `.env.local` and on the
server, never in a client component and never in the repository. A deployment does not need it — the
research is not written to Supabase there.

---

## The shipped research

`seed/` ships with the repository so a fresh clone renders a complete dashboard instead of empty
states. It is **not** research output: every row taken from it is tagged and shown with a `Sample`
badge in the UI, and its CSV rows are written as `Data source = sample`. A live research run always
supersedes the sample record for the same company.

`data/` holds the output of live runs, and six completed runs are committed there across five
companies — the ones below are what they actually found, and each run's timeline is on its run
page:

| Run | Input | Result |
| --- | --- | --- |
| Ghost | `ghost.org/about` + `ghost.org` | Role traced to *Senior Security Engineer* on the Ghost careers site; company profiled from its own pages and the Ghost Foundation record; `evan@ghost.org` read verbatim from a public commit trailer and corroborated by `CODEOWNERS`, plus the published `security@` and `support@` team inboxes. |
| Clera | a live `getclera.com` posting for a Developer Relations engineer | Profiled as Clera — an AI agent platform whose agents talk to candidates over messaging and voice; four contacts, each cited, led by the three co-founders (CTO, CEO, COO) and the company's published general mailbox. |
| Sentry | a live `sentry.io/careers/…` posting for *Senior Software Engineer, Billing Platform* | Company profiled as Functional Software, Inc. (SF, 200+ people, $217M raised, Django/ClickHouse); 14 people discovered, 10 verified against MX and the page they were read on, 4 derived from the domain pattern and marked `likely` rather than `verified`. |
| Cursor | a live `cursor.com/careers/…` posting for *Community Operations Lead* | Profiled as Anysphere, Inc.; 7 contacts from 38 sources, led by the community-programme owner (95) and the community, students and hiring team inboxes. |
| Diagrid | a live `jobs.ashbyhq.com/diagrid/…` posting for *Developer Advocate* | Profiled as Diagrid (Seattle; cloud-native infrastructure around Dapr and Kubernetes; $24.2M raised); 18 people, each with a cited source — eight of their addresses read verbatim off public `dapr/dapr` commit pages. The top point of contact is the company's own Developer Advocate (91), then the Head of People who owns recruiting (90) and the Dapr runtime team lead (66). |

**A run takes a few minutes**, because it reads real pages: the listing, the company's own team and
about pages, search results, mail routing and Gravatar. The pipeline is deliberately bounded — the
scout stops at a dozen cited people or about twenty tool calls, and every stage splits its budget
between *reading* and *answering*, so a stage that has spent its research window is told to report
what it found instead of being cut off with nothing. A run always lands inside the fifteen minutes a
Netlify background function is given.

### The watchdog

A run that reads real pages can crawl, and a crawl that never saves is a crawl the user waits on
for nothing. So the dashboard watches the runs: when one has gone quiet for nine minutes without
recording a step, it is marked failed rather than left spinning forever, and the run page offers
**Run the research again**, which redoes the stages and saves over the same company record.

The check rides the dashboard's own polling, so it works in development and in production without
a background worker.

---

## HTTP API

Everything below `/api` except the sign-in routes needs a session cookie: a request without one
gets `401`.

| Method | Route | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/signup` | Create an account and start a session. Body: `{ email, password }`. |
| `POST` | `/api/auth/signin` | Start a session. Body: `{ email, password }`. |
| `POST` | `/api/auth/signout` | Sign out. |
| `POST` | `/api/research` | Start a run. Body: `{ jobUrl, companyUrl }` or `{ jobPath, companyUrl }`. Returns `{ ok, runId }` — the research itself carries on in the background function. |
| `POST` | `/api/job-listings` | Upload a listing. Multipart `file`; returns `{ path }`. |
| `GET` | `/api/runs/:runId` | Run status and pipeline timeline. |
| `POST` | `/api/runs/:runId/continue` | Run the research again for a finished run. |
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
4. **No invented people.** If a company publishes no named staff — on its own pages or in public
   commit metadata — Mono reports no named staff.
5. **Shared mailboxes are not people.** They are listed separately and marked `role`.

---

## Built for Netlify Unwrapped 2026

Mono enters with **Netlify Server**: the Next.js app and its API routes, the background function the
research runs in, the scheduled function that sweeps stale research, and the Edge gate in front of
them — so the whole thing is one repository, one build and one deployable, with no servers to
provision and no cron to set up. The **AI Gateway** is the reasoning layer of the research pipeline
and the **Netlify Database** holds the research runs, the companies and the contacts. See
`CHALLENGE.md` for the full analysis and `SUBMISSION.md` for the submission checklist.

## License

Apache-2.0
