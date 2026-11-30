---
description: How to run a Mono company contact research run from start to finished save.
---

# Running a Mono research run

A run always has the shape below. Skip nothing, and never shortcut the verification step.

Call `record_progress` with the run id as each stage starts and finishes — the dashboard shows
those steps live while the run is in flight.

## 1. Read the request

The message contains a **run id**, a **job listing URL** and a **company website**. Keep the run id:
`save_research` needs it.

If the job listing URL or website is missing, ask for it and stop.

## 2. Analyse the job

Delegate to `job-analyst`:

```json
{ "message": "Run id <id>. Analyse this job listing: <jobUrl>. Return the role title, seniority, department, location, responsibilities, requirements, skills, hiring signals and matching keywords." }
```

The analyst reads the listing with `fetch_page` (and `search_web` if the listing is behind a
redirect or an aggregator). Its answer is the job profile you save.

## 3. Research the company

Delegate to `company-researcher`:

```json
{ "message": "Run id <id>. Research <companyWebsite> for the role <title>. Return name, domain, what the company does, industry, employee count, headquarters, funding, products, tech stack, who is hiring and every source URL you used." }
```

Stages 2 and 3 are independent — start both specialists together and wait for both results.

## 4. Find the people

Delegate to `contact-scout`:

```json
{ "message": "Run id <id>. For <companyDomain> (<companyWebsite>) find publicly available professional contacts for the role <title>. Crawl the site, search the web, and return name, title, email, department, source URL and your verification notes for each person." }
```

The scout crawls the site with `crawl_company`, reads promising pages with `fetch_page`, searches
for people with `search_web`, and verifies with `verify_email`. It works to a budget — a dozen
cited people, roughly twenty tool calls — and stops there.

## 5. Rank the points of contact

Delegate to `poc-ranker`:

```json
{ "message": "Run id <id>. Rank these contacts for the role <title> ... <contacts>. Give each contact a relevance score 0-100 and one sentence of reasoning, and list the top points of contact." }
```

## 6. Save

Call `save_research` once with:

- `company` — the researched profile, including `sources` (every URL you actually used)
- `job` — the job profile from stage 2
- `contacts` — merged from stages 4 and 5, each with `verification`, `confidence`, `signals`,
  `sourceUrl`, `pocRelevant`, `relevanceScore` and `relevanceReason`

Then report back in one short paragraph: what the company is, how many contacts were found, how
many are points of contact for this role, and the company id the dashboard will use.
