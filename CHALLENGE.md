# Netlify Unwrapped 2026 — Analysis

**Source:** the Netlify Unwrapped brief (December 1–14, 2026)
**Project:** Mono — AI-powered company contact intelligence platform
**Entry:** Week 1 (December 1–7) · declared primitive **Netlify Server**

## The brief

> Pick a theme, build with a Netlify primitive, ship.

Three rules, and all three have to be true:

1. **Pick a theme.** The app must be new — built on or after December 1 — and
   only one app per theme.
2. **Build with a Netlify primitive.** The app has to use one of that week’s
   featured primitives to power a core feature. That is what qualifies it.
3. **Ship it.** Submit the live Netlify site by **11:59pm PT Monday, December 7**
   (week 1) or **11:59pm PT Monday, December 14** (week 2). The site stays live
   and free to use, **no new production deploys after submitting** until the
   winners are announced on **December 18**, and judging looks at the final
   production deployment made before the deadline.

## The two weeks

| Week | Theme | Featured primitives | Deadline |
| --- | --- | --- | --- |
| 1 (Dec 1–7) | Gifting or games | Netlify Server, Netlify Agent Runners | Dec 7, 11:59pm PT |
| 2 (Dec 8–14) | Work tools or year in review | **Netlify AI Gateway, Netlify Database** | Dec 14, 11:59pm PT |

## Why Mono enters in week 1

Mono is a **work tool** — a research desk for outbound recruiting — and it is
filed in week 1 on **Netlify Server**, the primitive that week features. It
also uses the other two primitives on the platform, and they do real work in
it:

- **Netlify Server** powers the core feature, because of what the core
  feature *is*. A research run reads the job listing, crawls the company
  site, searches the public web, checks mail exchangers and pulls facts from
  Wikipedia and the SEC archive — five to fifteen minutes of real network
  work. A Netlify function answering the browser has ten seconds; a
  **background function** has fifteen minutes. So the pipeline runs as a
  background function, the API routes are serverless functions on the same
  runtime, the daily freshness sweep is a **scheduled function**, and the
  request gate runs at the **Edge**. One repository, one build, one
  deployable — no servers to provision, no containers to keep alive, no cron
  to set up, which is what lets the app be free to use with nothing
  configured.
- **Netlify AI Gateway** is the reasoning layer. The research pipeline is
  four specialists that read a job listing, crawl a company site, search the
  public web, verify addresses and rank the people who hire for the role.
  Every one of those model calls goes through the gateway, which fronts
  Anthropic, OpenAI, Gemini and — through OpenRouter — MiniMax. The gateway
  is not a wrapper around the app: it *is* the app’s reasoning layer, and
  the model id is a deployment setting rather than a hard-coded choice.
- **Netlify Database** stores the product’s state: the accounts, the research
  runs, the companies and the contacts. It is Postgres, provisioned by the
  platform and reachable through `NETLIFY_DB_URL`, so a deployment needs no
  third-party database and no setup step of its own.

The theme slots for the two weeks are *gifting or games* and *work tools*,
and Mono is a work tool. The entry is filed in week 1 on the strength of the
primitive: Netlify Server is what makes the research run possible at all.

## Requirements Mono satisfies

- **New.** The Netlify version of Mono — the server runtime, the AI Gateway
  pipeline, the background function, the database — is built on December 2,
  2026.
- **A Netlify primitive powers a core feature.** Netlify Server does (above),
  and so do the AI Gateway and Netlify Database.
- **Shipped as a live Netlify site**, free to use, with the final production
  deployment made before December 7.
- **One app per theme.** One app: Mono.

## The project

Users paste a **job listing URL** and the **company website**. Mono then:

1. Analyses the job description into a structured role profile.
2. Researches the company — its own pages first, then the public web,
   Wikipedia and the SEC archive.
3. Discovers publicly available professional email addresses.
4. Identifies the relevant POCs (hiring managers, recruiters, engineering
   managers, department leads) and ranks them for that specific role.

The dashboard shows company profiles and research results, the whole contact
directory with names, titles, emails, departments, source links, verification
status and confidence, search and filters, the ranked points of contact, saved
companies with their own directories, and a CSV export.

### Constraints from the brief

- The agents must **actually perform research** — no mock data.
- Polished, minimal, professional UI; **light theme**; intuitive navigation;
  a functional end-to-end experience.
- The app must be **free to use** and stay live.

## What still has to happen before December 7

1. Connect the repository to Netlify and deploy it.
2. Attach a Netlify Database (the platform provisions it) and let the
   migrations run.
3. Set `MONO_SESSION_SECRET` and `MONO_FUNCTION_SECRET` in the Netlify
   environment.
4. Do a real research run against a live listing on the deployed site.
5. Record the demo, submit the live URL, and stop deploying.
