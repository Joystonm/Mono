# Challenge submission — Netlify Unwrapped 2026

Everything here is ready to copy. Three things have to come from you: the public repository URL,
the live Netlify URL, and the account that will run the demo.

**Entry:** week 2 (December 8–14), theme *work tools*.
**Primitives used:** Netlify AI Gateway (the reasoning layer) and Netlify Database (the store).
**Deadline:** 11:59pm PT, Monday, December 14. **No production deploys after you submit** until
the winners are announced on December 18.

---

## 1. Publish the repository

There is no `gh` CLI on this machine and no remote is configured, so create the repo at
<https://github.com/new> (public, no README — this repo already has one), then:

```bash
cd /f/Mono
git remote add origin https://github.com/<you>/<repo>.git
git branch -M main
git push -u origin main
```

**About the December 1 rule.** The rule says the app must be new — built on or after December 1.
The Netlify version of Mono is: the AI Gateway pipeline, the background function and the database
were all built on December 2. But this repository's first commits are dated November 30, and a
judge reading the history may not distinguish "the app" from "the repository". Two clean options:

- **Publish this repository as it is** and say plainly in the submission description that the
  Netlify Unwrapped entry is the December 2 build — the AI Gateway pipeline, the background
  function and the Netlify Database.
- **Publish a fresh public repository** containing only the Netlify version, so the whole history
  begins on December 1 or later. This is the unambiguous option, and it costs one `git init` and a
  push.

---

## 2. Deploy to Netlify

### 2.1 Connect the site

Netlify → **Add new site** → **Import an existing project** → pick the repository. The build
settings are in `netlify.toml` already:

| Setting | Value |
| --- | --- |
| Build command | `npm run build` |
| Publish directory | `.next` |
| Node version | 22 |

There is no plugin configuration: the Next.js app is at the root of the repository, which is where
Netlify's framework detection finds it.

The first production deploy is what activates the **Netlify AI Gateway** — the gateway only
answers after a real deploy — so deploy once before you test the model.

### 2.2 Attach the database

`@netlify/database` is a dependency, so Netlify provisions Postgres for the site and injects
`NETLIFY_DB_URL`. The migration in `netlify/database/migrations/20261202090000_init.sql` creates
`accounts`, `runs`, `companies` and `contacts` and is applied on deploy. Nothing to paste.

This is where the research lives — the companies, the contacts and the runs.

To work on the schema locally:

```bash
npx netlify database init
```

### 2.3 Set the environment

**Site configuration → Environment variables:**

| Variable | Value |
| --- | --- |
| `MONO_SESSION_SECRET` | a long random string — signs the session cookie. **Required**: the deployment has no writable filesystem, so without it the key is kept in memory per instance and a session does not travel between them. |
| `MONO_FUNCTION_SECRET` | a long random string — authenticates the call to the background function |
| `MONO_MODEL` | the gateway model, e.g. `claude-sonnet-5-5` or `minimax/minimax-m3.1-flash` |
| `SUPABASE_URL` | optional — your Supabase project URL, for the sign-in |
| `SUPABASE_ANON_KEY` | optional — the anon key, for the sign-in |

`MONO_MODEL` is optional — Mono defaults to `minimax/minimax-m3.1-flash`, served through the
gateway by OpenRouter — but setting it explicitly makes the model obvious in the run log, and
`claude-sonnet-5-5` is the stronger of the two for multi-step research.

**The store and the identity are separate.** The research lives in the Netlify Database whichever
way you sign in. If you set the two `SUPABASE_*` values above, Mono creates and signs in accounts
with Supabase Auth and keeps the research in Netlify's Postgres; leave them unset and Mono keeps
its own accounts in the `accounts` table. Either way the Netlify Database is the store — the two
`SUPABASE_*` values never move the research, because only the service-role key can put it in
Supabase's own tables, and a deployment does not set that key.

Two notes if you do use Supabase for sign-in:

- In Supabase → **Authentication → Sign In / Providers**, turn **Confirm email** off, or confirm
  the demo account before the recording — otherwise the sign-up leaves you signed out.
- `SUPABASE_SERVICE_ROLE_KEY` is not needed: the research is not written to Supabase.

Leave `OPENAI_BASE_URL` / `OPENAI_API_KEY` unset too: Netlify injects its own
gateway pair, and a key you set yourself would take priority over the gateway.

Both primitives need a **credit-based Netlify plan**. The free tier has neither.

### 2.4 Check the deployment

1. Open the site. It should render the dashboard with the bundled research already in place — the
   research is bundled into `lib/mono/bundled.json` at build time, so a fresh deployment
   opens populated rather than empty.
2. **Create an account** at `/signup` — an email and a password, no third-party setup. It is a row
   in the `accounts` table, or a Supabase user if you set Supabase for the sign-in.
3. Paste a **real** job listing and company website and press **Run research**. The run goes to
   the background function and the dashboard polls for it. The company appears under **Companies**
   with no `Sample` badge — that badge only ever appears on the bundled sample dataset.
4. Open **Contacts** and check that the new addresses are there with a verification status and a
   source link.
5. The company list is **shared**: sign in with a second account and the company you just
   researched is already there, marked "Yours" for the account that ran it. Nobody searches twice.
   The contacts and the run history stay with the account that found them — the second account
   sees the company, and its own directory.
6. Nothing in the directory shows a date. Research older than a month is deleted rather than
   shown, and the sweep runs after every research run and once a day on a schedule.

---

## 3. The demo

### Checklist for the demo video

1. **The home page** — the hero, the coverage tiles, the top points of contact, the saved
   companies.
2. **Paste and run** — show the form filling in and the run timeline advancing.
3. **The pipeline** — open the run page and show the four stages (job analysed → company
   researched → contacts discovered → POCs ranked).
4. **The company profile** — the analysed role, the facts, the source links, the ranked POCs.
5. **The directory** — filter by verification status and department, search a name, toggle
   "Points of contact only".
6. **The evidence** — open a contact's source link and the verification badge's tooltip.
7. **The export** — download the CSV.
8. **The run history** — `/runs`, every run with its status and duration.
9. *(Optional)* **The accounts** — `/signup`, sign in with a second account, and the shared
   directory: the first account's research is already there to start from, marked "Yours" for
   whoever ran it, while the contacts and the runs stay with the account that owns them.

**Start the run before you record.** A run takes a few minutes because the agents read real pages.
Press **Run research** first, film steps 3–6 against the finished companies, and come back to the
run page for step 2 — the timeline is persisted, so it still shows every stage it went through.

Recording notes: 1440×900 is enough, the UI is a light theme, and the sidebar shows live coverage
counts. Keep the run page open in a second tab during step 3 so the pipeline is visible while you
talk. The interface is editorial — paper background, hairline rules, one oxblood accent, mono
figures — so it holds up in a recording without looking like a template.

### Say the primitives out loud

Judging is on whether a Netlify primitive powers a core feature, so it is worth naming it out loud
in the video, in one sentence each:

- **"The four research agents talk to the Netlify AI Gateway — it fronts Claude, GPT and MiniMax
  from one endpoint, so the model is a deployment setting, not a code change."**
- **"The research runs, the companies and the contacts live in the Netlify Database —
  Postgres that Netlify provisions and migrates on deploy."**
- **"The company directory is one row per company, shared across accounts — so the research one
  person did is already on file for the next person. The contacts and the run history stay with
  the account that owns them. A scheduled function sweeps out anything older than a month, so it
  never goes stale."**

---

## 4. Short description (form limit: 100 characters)

> Paste a job link, get the verified contacts who hire for that role. AI Gateway + Database.

(87 characters)

## 5. Longer description (if the form has room)

> **Mono** is company contact intelligence. Paste a job listing URL and the company website; four
> agents read the listing, research the company, find publicly listed professional email
> addresses, verify each one against real signals (MX records, the pages they actually appeared
> on), and rank the people most likely to hire for that specific role.
>
> The reasoning runs on the **Netlify AI Gateway** — one endpoint in front of Claude, GPT and
> MiniMax — and the research runs, companies and contacts live in the **Netlify
> Database**, Postgres that Netlify provisions and migrates on deploy. The research pipeline is a
> Netlify background function, so a run that reads real pages can take as long as it needs.
>
> Every contact ships with a source URL, a verification status and a confidence score, so you can
> check the work before you send the first email. Filter, search, rank, export to CSV.
>
> The company directory is shared: a company one account researched is on file for every account,
> so the second person to look starts from the first person's findings instead of paying for the
> same search again. The contacts found for it and the run history stay with the account that
> owns them. Research older than a month is deleted rather than shown — a daily scheduled sweep
> and a sweep after every run keep the directory current.

## 6. X post

> Built for [@Netlify](https://x.com/netlify) Unwrapped 🧵
>
> **Mono** — company contact intelligence, on the Netlify AI Gateway and the Netlify Database.
>
> Paste a job listing + the company website. Four agents read the listing, research the company,
> find publicly listed professional emails, verify each one against real signals (MX records, pages
> they actually appeared on), and rank the people most likely to hire for that specific role.
>
> Every contact ships with a source URL, a verification status and a confidence score — so you can
> check the work before you send the first email. Filter, search, rank, export to CSV.
>
> Live: <SITE_URL>
> Code: <REPO_URL>
>
> #NetlifyUnwrapped

Paste it yourself so the post comes from your account, and make sure the account follows `@netlify`
and the post tags it.

---

## 7. After you submit

- **Stop deploying.** The rules say no new production deploys after submitting until the winners
  are announced on December 18, and judging looks at the final production deployment made before
  the deadline. Every deploy after that risks the entry.
- **Keep the site live and free to use.** Do not put the site behind a paywall or take it down.
- **Do not rename or restructure the app** after submitting — the judging deployment is the one
  that was live at the deadline.
