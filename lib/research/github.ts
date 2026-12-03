import { BOT_USER_AGENT, withTimeout } from "./http";

/**
 * Public GitHub addresses.
 *
 * A developer's professional address is often published in plain sight: it is
 * the author of a commit, the co-author in a trailer, the owner of a
 * `CODEOWNERS` line. Those are observations, not guesses — the address is
 * printed on a public page with the person's name beside it.
 *
 * The GitHub API is used rather than the website because the API returns the
 * raw author email, which the HTML pages deliberately hide.
 *
 * The API is rate limited to a handful of requests a minute without a token,
 * so every call here is counted and the search stops as soon as it has enough
 * to work with.
 */

export interface GitHubAddress {
  /** The person's name, as GitHub records it. */
  name: string;
  email: string;
  /** The public page the address was read from. */
  sourceUrl: string;
  /** How the address was found. */
  note: string;
}

export interface GitHubOutcome {
  addresses: GitHubAddress[];
  /** The repositories that were searched. */
  repos: string[];
  note?: string;
}

interface CommitItem {
  sha?: string;
  html_url?: string;
  commit?: {
    message?: string;
    author?: { name?: string; email?: string; date?: string };
    committer?: { name?: string; email?: string; date?: string };
  };
}

function token(): string | undefined {
  const value = process.env.GITHUB_TOKEN?.trim();
  return value && value.length > 0 ? value : undefined;
}

function headers(): Record<string, string> {
  const base: Record<string, string> = {
    accept: "application/vnd.github+json",
    "user-agent": BOT_USER_AGENT,
    "x-github-api-version": "2022-11-28",
  };
  const key = token();
  if (key) base.authorization = `Bearer ${key}`;
  return base;
}

/**
 * Reads the addresses out of a commit.
 *
 * Three places can carry one: the author, the committer, and the co-author
 * trailers (`Co-authored-by: Name <address>`). The trailers are the richest
 * source — a commit made by one person frequently names the reviewers who
 * work at the same company.
 */
function addressesInCommit(item: CommitItem, domain: string): GitHubAddress[] {
  const found: GitHubAddress[] = [];
  const url = item.html_url ?? "";
  const push = (name: string, email: string, note: string): void => {
    const address = email.trim().toLowerCase();
    if (!address.endsWith(`@${domain}`)) return;
    if (found.some((entry) => entry.email === address)) return;
    found.push({ name: name.trim() || "Unknown", email: address, sourceUrl: url, note });
  };

  const author = item.commit?.author;
  if (author?.email) push(author.name ?? "", author.email, "Commit author");

  const committer = item.commit?.committer;
  if (committer?.email) push(committer.name ?? "", committer.email, "Committer");

  const message = item.commit?.message ?? "";
  const trailers = /([A-Za-z][\w.'-]*(?:[ ][A-Za-z][\w.'-]*){0,3})[ ]<([^<>@\s]+@[^<>\s]+)>/g;
  let match: RegExpExecArray | null;
  while ((match = trailers.exec(message)) !== null) {
    push(match[1] ?? "", match[2] ?? "", "Named in the commit message");
  }

  return found;
}

/** One API call, with the failure modes reported rather than thrown. */
async function githubGet<T>(
  path: string,
  signal?: AbortSignal,
): Promise<{ data: T | null; note?: string }> {
  try {
    const response = await fetch(`https://api.github.com${path}`, {
      headers: headers(),
      signal: withTimeout(12_000, signal),
    });
    if (response.status === 403 || response.status === 429) {
      const reset = response.headers.get("x-ratelimit-reset");
      return { data: null, note: `GitHub rate limit reached${reset ? ` (resets at ${reset})` : ""}` };
    }
    if (!response.ok) return { data: null, note: `GitHub answered HTTP ${response.status}` };
    return { data: (await response.json()) as T };
  } catch (error) {
    return { data: null, note: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Finds the public GitHub addresses at a company's domain.
 *
 * The commit search is tried first — one call can cover several repositories,
 * and the trailers in the results name people the company never lists. When
 * that finds nothing, the company's own repositories are read instead, which
 * is slower but does not depend on the search index.
 */
export async function githubAddresses(options: {
  domain: string;
  companyName?: string;
  limit?: number;
  signal?: AbortSignal;
}): Promise<GitHubOutcome> {
  const domain = options.domain.trim().toLowerCase().replace(/^www\./, "");
  const limit = Math.max(1, Math.min(options.limit ?? 25, 50));
  const addresses: GitHubAddress[] = [];
  const repos: string[] = [];
  const notes: string[] = [];

  const add = (entries: GitHubAddress[]): void => {
    for (const entry of entries) {
      if (addresses.length >= limit) return;
      if (addresses.some((existing) => existing.email === entry.email)) continue;
      addresses.push(entry);
    }
  };

  /* ── 1. commit search ───────────────────────────────────── */
  const query = encodeURIComponent(domain);
  const perPage = Math.min(50, limit);
  const searched = await githubGet<{ items?: CommitItem[] }>(
    `/search/commits?q=${query}&per_page=${perPage}`,
    options.signal,
  );
  if (searched.note) notes.push(searched.note);

  for (const item of searched.data?.items ?? []) {
    const html = item.html_url ?? "";
    if (html) {
      const repo = html.match(/^https?:\/\/github\.com\/([^/]+\/[^/]+)\//)?.[1];
      if (repo && !repos.includes(repo)) repos.push(repo);
    }
    add(addressesInCommit(item, domain));
  }

  // One page is rarely the whole story for a busy project — a second page
  // finds the people whose only commit was a while ago.
  if (addresses.length < limit && (searched.data?.items?.length ?? 0) >= perPage) {
    const next = await githubGet<{ items?: CommitItem[] }>(
      `/search/commits?q=${query}&per_page=${perPage}&page=2`,
      options.signal,
    );
    if (next.note) notes.push(next.note);
    for (const item of next.data?.items ?? []) {
      const html = item.html_url ?? "";
      if (html) {
        const repo = html.match(/^https?:\/\/github\.com\/([^/]+\/[^/]+)\//)?.[1];
        if (repo && !repos.includes(repo)) repos.push(repo);
      }
      add(addressesInCommit(item, domain));
    }
  }

  if (addresses.length >= limit) {
    return { addresses, repos, note: notes.length > 0 ? notes.join("; ") : undefined };
  }

  /* ── 2. the company's own repositories ──────────────────── */
  const name = (options.companyName ?? domain.split(".")[0] ?? "").trim();
  if (name) {
    const users = await githubGet<{ items?: Array<{ login?: string }> }>(
      `/search/users?q=${encodeURIComponent(name)}&per_page=5`,
      options.signal,
    );
    if (users.note) notes.push(users.note);

    for (const user of (users.data?.items ?? []).slice(0, 2)) {
      const login = user.login;
      if (!login) continue;

      const listed = await githubGet<Array<{ full_name?: string }>>(
        `/users/${encodeURIComponent(login)}/repos?per_page=20&sort=pushed`,
        options.signal,
      );
      if (listed.note) notes.push(listed.note);

      for (const repo of (listed.data ?? []).slice(0, 5)) {
        if (addresses.length >= limit) break;
        const full = repo.full_name;
        if (!full) continue;
        if (!repos.includes(full)) repos.push(full);

        const commits = await githubGet<CommitItem[]>(
          `/repos/${full}/commits?per_page=50`,
          options.signal,
        );
        if (commits.note) notes.push(commits.note);
        for (const item of commits.data ?? []) add(addressesInCommit(item, domain));
      }
    }
  }

  return { addresses, repos, note: notes.length > 0 ? notes.join("; ") : undefined };
}
