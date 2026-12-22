# bounty-radar

Rank public open-source cash bounties by how *winnable* they actually are.

Bounty boards in 2026 are a flood: within days of a listing going live, an "easy" $10 task
collects 20–90 AI-generated pull requests, and a large share of listings that claim to be
open are dead — the GitHub issue was closed weeks ago, the bounty was frozen, the repo is a
zero-star stub, or the payment is merely *promised* rather than escrowed. `bounty-radar`
pulls the public feeds, checks every listing against live GitHub data, and prints one
transparent score so you can skip the noise in seconds.

```
SCORE  AMOUNT   ESCROW    COMPETITION      TARGET                 SOURCE     TITLE
-----  -------  --------  ---------------  ---------------------  ---------  -------------------------------
 49    $15,999  escrowed  prs:2            microg/GmsCore#2994    bountyhub  [BOUNTY] RCS Support [14999$]
 26    $300     escrowed  prs:12           microg/GmsCore#1272    bountyhub  Implementation of Nearby Share
 25    $1,000   unknown   subs:0           earn.superteam.fun     superteam  Superteam UK Internships with Startups
 23    $150     escrowed  prs:19           microg/GmsCore#580     bountyhub  What's the status on Google Cast ...
 21    $300     unknown   subs:2           earn.superteam.fun     superteam  Write a Twitter thread on MeteoraMY LP ...
 20    $2,340   escrowed  prs:26           microg/GmsCore#2843    bountyhub  [BOUNTY] WearOS Support
  8    $160     escrowed  prs:17           gqrx-sdr/gqrx#1445     bountyhub  SoapyRemote device frequently crashes ...
  5    $500     unknown   subs:52          earn.superteam.fun     superteam  Build an Autonomous Capital Agent on Solana ...
  0    $2,434   unknown   prs:6            kistek/boss-demo#3     boss       Demo GitHub Issue with Bounty
  0    $1,050   unknown   prs:19           jbilcke-hf/clapper#5   boss       Improve ComfyUI integration
```

Sample run: `bounty-radar --enrich --reasons --no-color --min 1 --exclude SPLURT-Station/S.P.L.U.R.T-tg`
on 2026-12-22. Of 45 listings that the platforms report as open, 16 were already closed on
GitHub or filtered out; of the 29 survivors, only 6 reached 20. Only one listing is both
escrowed and lightly contested — a $15,999 Android project with 2 competing PRs. Every
BOSS.dev listing scored 0 (stale, 5–60 competing PRs), every Superteam listing is flagged
`HUMAN_ONLY`, and the two Superteam entries near the top are region-locked (United
Kingdom, Malaysia) with 0 and 2 submissions. Submissions that allow AI agents are tracked
via the `agentAccess` field, and none were open on this run.

## What it does

1. **Fetches** open listings from [Opire](https://opire.dev),
   [BountyHub](https://bountyhub.dev), [BOSS.dev](https://boss.dev) and
   [Superteam Earn](https://earn.superteam.fun), and optionally from GitHub issue search
   (`--github`).
2. **Normalises** them into one schema: amount, escrow status, assignment, claimed/frozen
   flags, claimer/trying counts, issue state.
3. **Verifies against GitHub** (`--enrich`): replaces the platform's cached issue state
   with the live one, counts competing pull requests linked to the issue, updates the
   comment count, and pulls repo signals (stars, last push, archived, fork).
4. **Scores** each listing 0–100 with fixed, printed rules and explains every point.

## Install & run

Requires Node.js 20+ and has **zero runtime dependencies**.

```bash
git clone https://github.com/Twin-Ghosts/bounty-radar.git
cd bounty-radar
node bin/bounty-radar.js                  # basic table (Opire + BountyHub + BOSS.dev + Superteam)
node bin/bounty-radar.js --enrich --reasons
node bin/bounty-radar.js --enrich --exclude SPLURT-Station/S.P.L.U.R.T-tg --min 1
```

`--enrich` (and `--github`) need a GitHub token. If you use the GitHub CLI, reuse its
token: `export GH_TOKEN=$(gh auth token)` (PowerShell: `$env:GH_TOKEN = gh auth token`).

```
Usage:
  bounty-radar [options]

  --platform <list>   Comma-separated sources: opire, bountyhub, boss, superteam, github
                      (default: opire,bountyhub,boss,superteam)
  --github            Shorthand for --platform opire,bountyhub,boss,superteam,github (needs a token)
  --enrich            Check each listing against live GitHub data (issue state, linked PRs,
                      repo liveness). Needs GH_TOKEN or GITHUB_TOKEN
  --min <usd>         Drop listings below this amount
  --exclude <repos>   Comma-separated owner/repo list to drop (e.g. aggregator bots)
  --state <file>      Remember listings in <file>; mark ones not in the previous scan with *
  --new               Show only listings not present in --state (requires --state)
  --top <n>           Show only the top n results
  --all               Keep listings whose GitHub issue is closed
  --reasons           Print the scoring reasons under each row
  --notes             Print per-listing notes (stale / frozen / promised-only warnings)
  --json              Print the full result as JSON
  --no-color          Disable ANSI colors
```

By default completed bounties (`solved`, `retracted`, `deleted`) are dropped, and so are
listings whose live GitHub issue is closed; pass `--all` to keep those.

### Watching for fresh listings

The only winnable bounties are the ones posted minutes ago, so run the radar on a timer
and let `--state` tell you what is actually new:

```bash
node bin/bounty-radar.js --state state.json --reasons          # first run: all rows marked *
node bin/bounty-radar.js --state state.json --reasons --new    # later runs: only unseen listings
```

`state.json` stores each listing's first-seen time (entries older than 60 days are pruned),
and `--json` includes `isNew` plus `stats.new`. A cron job or a `sleep` loop around the
`--new` form is enough to catch listings within minutes of them going live.

For hands-off monitoring, `.github/workflows/watch.yml` runs every 30 minutes, scans
Superteam Earn, and opens an issue labelled `agent-bounty` for every listing whose
`agentAccess` is `AGENT_ALLOWED` (issues created this way do not notify anyone by
default — watch the repo's issues or run the workflow manually).

## Scoring

Higher = more worth your time. Base score is 50.

| Signal | Delta | Why |
| --- | --- | --- |
| Funds escrowed (BountyHub `PAID`) | +25 | payout does not depend on the issuer's mood |
| Payment only promised (BountyHub `PROMISED`) | −15 | issuer may never pay |
| GitHub issue closed | −40 | listing is stale |
| Issue state unknown | −5 | not verified |
| Bounty marked claimed | −25 | someone is already on it |
| Exclusive assignment taken | −35 | it is not yours to take |
| Bounty frozen | −20 | the platform has paused it |
| Each linked PR | −8, capped at −45 | this is the swarm |
| Each claimer (Opire) | −2, capped at −15 | |
| Each 3 "trying" users (Opire) | −1, capped at −10 | |
| Each submission (Superteam Earn) | −2, capped at −30 | same swarm dynamics as PRs |
| Listing is human-only (`agentAccess=HUMAN_ONLY`) | −10 | terms exclude AI agents |
| Listing is region-restricted (Superteam `region`) | −10 | only open to residents of that region |
| 10+ issue comments | −1 per 10, capped at −10 | noise / long thread |
| Repo archived | −30 | no merges will happen |
| Repo < 5 stars | −10 | usually a stub or a farm |
| Repo is a fork | −10 | |
| No pushes for 180+ days | −15 | abandoned |

Every delta is printed as a reason (`--reasons`, or always in `--json`), so the score is
fully auditable.

## JSON output

`--json` prints the full, stable shape — handy for bots, dashboards, or your own filters:

```json
{
  "generatedAt": "2026-12-22T03:01:57.700Z",
  "opportunities": [
    {
      "source": "bountyhub",
      "title": "[BOUNTY] RCS Support [14999$]",
      "url": "https://github.com/microg/GmsCore/issues/2994",
      "repo": "microg/GmsCore",
      "issueNumber": 2994,
      "amount": { "value": 15999, "currency": "USD" },
      "escrow": "escrowed",
      "assignment": "open",
      "assignee": null,
      "claimed": false,
      "frozen": false,
      "issueState": "open",
      "competition": { "claimers": null, "trying": null, "comments": 703, "linkedPRs": 2, "submissions": null },
      "repoMeta": { "stars": 15852, "pushedAt": "2026-12-21T14:57:59Z", "archived": false, "isFork": false },
      "deadline": null,
      "agentAccess": null,
      "region": null,
      "score": 49,
      "reasons": ["funds escrowed (+25)", "2 competing PRs (-16)", "703 issue comments (-10)"]
    }
  ],
  "errors": [],
  "stats": { "fetched": 45, "kept": 29 }
}
```

## Library use

```js
import { scan } from 'bounty-radar';

const result = await scan({ enrich: true, token: process.env.GH_TOKEN, minAmount: 50 });
for (const opp of result.opportunities) {
  console.log(opp.score, opp.amount?.value, opp.url);
}
```

## Sources & limitations

- **Opire** — public JSON feed (`api.opire.dev/rewards`). Opire does not expose escrow
  status, so rewards are marked `unknown` and carry a note.
- **BountyHub** — public JSON feed (`api.bountyhub.dev/api/bounties`), capped at 100
  listings per request; a truncated list is flagged in notes.
- **BOSS.dev** — public JSON feed (`api.boss.dev/rpc/issues/gh/unsolved`), which is what
  the website itself uses (its origin-detail endpoint needs auth). BOSS.dev does not expose
  escrow status, and payouts are restricted to residents of supported countries — check
  their terms before working on a listing.
- **Superteam Earn** — public JSON feed (`earn.superteam.fun/api/listings?status=open`,
  what the site itself uses). Rewards are paid through Superteam, so escrow status is
  `unknown` here; the feed's `agentAccess` field (`HUMAN_ONLY` / `AGENT_ALLOWED`) is kept
  on each listing and reflected in the score. Non-USD rewards are listed without a dollar
  amount. The open feed omits region restrictions, so each listing page is also fetched
  (one small HTML request per listing) to read its `region` — region-locked listings such
  as *United Kingdom* or *Malaysia* get a note and a `region` field.
- **GitHub** (`--github`) — two issue searches (`label:bounty`, `"bounty" in:title`).
  Reward terms and amounts there are parsed from text and are unverified by design.
- The score is a heuristic priority signal, not a guarantee. Always open the issue and
  read the terms before writing code.
- `linkedPRs` counts pull requests that cross-reference the issue (open and closed), so it
  is a competition proxy, not a live count of open PRs.
- GitHub API rate limits apply to `--enrich`: 60 requests/hour unauthenticated (too low for
  a full run) or 5,000/hour with a token. One issue, one timeline and one repo request per
  listing (repo data is cached per repo).

## Development

```bash
node --test        # 44 tests, node:test, no dependencies, network mocked via fixtures
node bin/bounty-radar.js --fixture fixtures/combined.json --no-color --reasons   # offline demo
```

Layout: `bin/` CLI, `src/sources/` platform adapters, `src/enrich.js` live GitHub checks,
`src/score.js` scoring, `src/state.js` first-seen tracking, `src/alerts.js` + `scripts/`
agent-listing alerts, `src/render.js` table output, `fixtures/` trimmed real API responses
used by the tests.

## License

MIT
