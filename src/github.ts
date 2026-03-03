/**
 * GitHub REST API integration for Gravity Claw.
 * Requires GITHUB_TOKEN env var for authenticated requests (higher rate limits + private repos).
 */

const BASE = 'https://api.github.com';

function headers(): Record<string, string> {
    const token = process.env.GITHUB_TOKEN;
    return {
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    };
}

async function ghFetch(path: string, options: RequestInit = {}): Promise<any> {
    const res = await fetch(`${BASE}${path}`, { ...options, headers: { ...headers(), ...(options.headers as any || {}) } });
    if (!res.ok) {
        const err = await res.text().catch(() => res.statusText);
        throw new Error(`GitHub API ${res.status}: ${err.substring(0, 200)}`);
    }
    return res.json();
}

/** List open pull requests for a repo. */
export async function listPullRequests(owner: string, repo: string, state: 'open' | 'closed' | 'all' = 'open'): Promise<string> {
    const prs = await ghFetch(`/repos/${owner}/${repo}/pulls?state=${state}&per_page=10`);
    if (!prs.length) return `No ${state} pull requests found in ${owner}/${repo}.`;
    return prs.map((pr: any) => `#${pr.number} [${pr.state}] ${pr.title}\n  by @${pr.user.login} | ${pr.created_at.substring(0, 10)} | ${pr.html_url}`).join('\n\n');
}

/** Get details and file summary of a specific PR. */
export async function getPullRequest(owner: string, repo: string, prNumber: number): Promise<string> {
    const [pr, files] = await Promise.all([
        ghFetch(`/repos/${owner}/${repo}/pulls/${prNumber}`),
        ghFetch(`/repos/${owner}/${repo}/pulls/${prNumber}/files`)
    ]);
    const fileList = files.slice(0, 10).map((f: any) => `  ${f.status} ${f.filename} (+${f.additions}/-${f.deletions})`).join('\n');
    return `PR #${pr.number}: ${pr.title}\nState: ${pr.state} | Author: @${pr.user.login}\nBody: ${(pr.body || 'No description').substring(0, 400)}\n\nFiles changed (${files.length}):\n${fileList}`;
}

/** Create a new GitHub issue. */
export async function createIssue(owner: string, repo: string, title: string, body: string, labels?: string[]): Promise<string> {
    const issue = await ghFetch(`/repos/${owner}/${repo}/issues`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, body, labels: labels || [] })
    });
    return `Issue created: #${issue.number} — "${issue.title}"\n${issue.html_url}`;
}

/** List recent commits on the default branch. */
export async function listCommits(owner: string, repo: string, limit = 10): Promise<string> {
    const commits = await ghFetch(`/repos/${owner}/${repo}/commits?per_page=${limit}`);
    return commits.map((c: any) =>
        `${c.sha.substring(0, 7)} ${c.commit.message.split('\n')[0].substring(0, 80)}\n  by ${c.commit.author.name} on ${c.commit.author.date.substring(0, 10)}`
    ).join('\n\n');
}

/** Search code across GitHub. */
export async function searchCode(query: string, owner?: string, repo?: string): Promise<string> {
    const q = encodeURIComponent(query + (owner && repo ? ` repo:${owner}/${repo}` : owner ? ` user:${owner}` : ''));
    const result = await ghFetch(`/search/code?q=${q}&per_page=8`);
    if (!result.items?.length) return 'No code results found.';
    return result.items.map((i: any) => `${i.repository.full_name} — ${i.path}\n  ${i.html_url}`).join('\n\n');
}
