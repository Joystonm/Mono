# eve Builder Challenge — Analysis

**Source:** https://eve.dev/challenge
**Deadline:** December 11, 2026
**Project:** Mono — AI-powered company contact intelligence platform

## Goal
> "Build an agent with eve. Give it a real task to do."

Possible projects include agents, extensions, integrations, and applications.
"Agents, extensions, integrations, and apps built with eve are all welcome."

Suggested concepts: turn Slack discussions into weekly summaries, voice-based question interface.

## Requirements & eligibility
- Build something useful with the **eve** framework.
- Select a concrete task and "build an agent that can do it."
- **Publish your code in a public repository.**
- "Any project built with the eve framework counts, including agents, extensions, integrations, and applications."

## Tech stack
No particular language, model, hosting provider, or individual Vercel product is mandatory.
The **only stated technical condition is using eve**.

Promoted stack: AI SDK, AI Gateway, Sandbox, Workflows, Connect, Passport, eve.
Optional starting points: Voice Agent, eve Web Chat, eve Coding Agent templates.

## Submission process
1. Complete and publish the project in a public repository.
2. Optionally record a demonstration video and provide its YouTube link.
3. Submit the repository URL and description through the challenge form.
   - Form asks for: repository URL, short description with a "0 / 100" counter, optional YouTube video.
4. Publish a public X post that follows and tags `@eve`, names the Builder Challenge,
   describes the project, and includes the repository link.
   - The eve team monitors public posts that tag the account and mention the challenge.

## Demo video
- **Not compulsory**, but "Projects with a video will be prioritized in judging."
- The video should demonstrate what the project does and how it works.

## Evaluation & judging
The eve team evaluates submissions on three criteria:
- **Technical complexity**
- **Usefulness**
- **Creativity**

Entries featuring a demo video receive priority in review. No scoring weights specified.

## Prizes
- **10 winners**, each receives:
  - **$100 in Vercel AI Gateway credits**
  - **Limited-edition eve swag**

## Timeline
- Submission deadline: **December 11, 2026**
- No other milestone or winner-announcement date given. Winners contacted on X.

## Help
Questions: tag `@eve` on X, or open a discussion in the `vercel/eve` GitHub repository.

---

## Project brief: Mono

Users paste a **job listing URL** and the **company website**. Mono uses AI agents to:
1. Analyse the job description.
2. Research the company.
3. Discover publicly available professional email addresses.
4. Identify relevant POCs (hiring managers, recruiters, engineering managers, department leads).

### Dashboard requirements
- View company profiles and research results.
- Browse all discovered company contacts.
- See names, job titles, emails, departments, and source links.
- View email verification status and confidence.
- Filter and search contacts.
- Identify the most relevant POCs for a specific job.
- Save multiple companies and revisit their contact directories.
- Export contacts to CSV.

### Constraints from the brief
- Use **eve** for agent orchestration and research workflows.
- Agents must **actually perform research** — no mock data.
- Polished, minimal, professional UI; **light theme**; intuitive navigation; functional end-to-end experience.
- AI: **MiniMax** is acceptable (user has a MiniMax token plan).
