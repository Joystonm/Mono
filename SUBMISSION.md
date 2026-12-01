# Challenge submission — eve Builder Challenge

Everything here is ready to copy. Two things have to come from you: the public repository URL and
a model key for the live demo run.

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

---

## 2. Run it live (needs a model key)

```bash
cd /f/Mono
cp .env.example .env.local
# then put your key in .env.local:
#   MINIMAX_API_KEY=<your minimax key>
#   MINIMAX_MODEL=MiniMax-M3.1-Flash
# leave MONO_GATEWAY_MODEL empty — a gateway id wins over the key
npm run dev
```

Open <http://localhost:3000>, **Create an account** — an email and a password, no third-party setup
— then paste a **real** job listing and company website and press **Run research**. The four agents
work through it and the company appears under **Companies** with no `Sample` badge — that badge only
ever appears on the bundled `seed/` dataset.

To use an AI Gateway model instead of MiniMax, run `npx eve login` and set
`MONO_GATEWAY_MODEL=anthropic/claude-sonnet-4.6` in `.env.local`.

### Optional: run it with a database (Supabase)

Mono runs **without** Supabase — that is the mode above, and it is the one to film: the accounts
are its own (scrypt hashes in `data/accounts.json`, an HMAC-signed session cookie) and the research
is JSON on disk. With Supabase keys in `.env.local` it also runs as a multi-user product backed by
Postgres, with a private storage bucket for uploaded job listings.

```bash
# 1. create a project at https://supabase.com
# 2. SQL → New query → paste supabase/schema.sql → Run
# 3. Project Settings → API → copy the keys into .env.local
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_ANON_KEY=<anon key>
SUPABASE_SERVICE_ROLE_KEY=<service role key>
```

Then `npm run dev` and open `/signup`. Every run, company and contact belongs to the account that
asked for it — the tables carry `auth.uid() = user_id` row-level security, and the agent writes to
the database through the service role so a run lands even with no browser open.

### Accounts in the demo

Mono always has accounts. Without Supabase they are its own — a scrypt password hash, a signed
`httpOnly` session cookie, and a directory per account under `data/accounts/<id>/`. Sign-up is
therefore part of the flow worth filming: `/signup` → the dashboard → **Sign out** in the sidebar →
back to `/login`. It takes about fifteen seconds and it shows the product has real auth rather than
a decorative login page.

### Checklist for the demo video

The challenge says videos are prioritised, so this is the one part of the entry that cannot be
automated.

1. **The home page** — the hero, the coverage tiles, the top points of contact, the saved companies.
2. **Paste and run** — show the form filling in and the run timeline advancing.
3. **The pipeline** — open the run page and show the four stages (job analysed → company
   researched → contacts discovered → POCs ranked).
4. **The company profile** — the analysed role, the facts, the source links, the ranked POCs.
5. **The directory** — filter by verification status and department, search a name, toggle
   "Points of contact only".
6. **The evidence** — open a contact's source link and the verification badge's tooltip.
7. **The export** — download the CSV.
8. **The run history** — `/runs`, every run with its status and duration.
9. *(Optional)* **The accounts** — `/signup`, sign in, and the dashboard showing only that
   account's research.

**Start the run before you record.** A run takes 5–15 minutes because the agents read real pages.
Press **Run research** first, film steps 3–6 against the finished companies, and come back to the
run page for step 2 — the timeline is persisted, so it still shows every stage it went through.

If a run ever crawls, the dashboard's watchdog cuts it short: after six quiet minutes the agent is
told to stop discovering and save what it has, and if it still has not saved five minutes later the
run is marked failed instead of spinning. A run always lands.

Recording notes: 1440×900 is enough, the UI is a light theme, and the sidebar shows live coverage
counts. Keep the run page open in a second tab during step 3 so the pipeline is visible while you
talk. The interface is editorial — paper background, hairline rules, one oxblood accent, mono
figures — so it holds up in a recording without looking like a template.

---

## 3. Short description (form limit: 100 characters)

> Paste a job link, get the verified contacts who hire for that role. Built with eve.

(83 characters)

## 4. X post

> Built with [@eve](https://x.com/eve) for the eve Builder Challenge 🏆
>
> **Mono** — company contact intelligence.
>
> Paste a job listing + the company website. Four eve agents read the listing, research the
> company, find publicly listed professional emails, verify each one against real signals (MX
> records, pages they actually appeared on), and rank the people most likely to hire for that
> specific role.
>
> Every contact ships with a source URL, a verification status and a confidence score — so you can
> check the work before you send the first email. Filter, search, rank, export to CSV.
>
> Code: <REPO_URL>
>
> #eveBuilderChallenge

Paste it yourself so the post comes from your account, and make sure the account follows `@eve` and
the post tags it.
