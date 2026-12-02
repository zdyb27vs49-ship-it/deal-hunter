# Deal Hunter

The scanner checks German and European deal feeds, records candidates in Neon Postgres, and sends Telegram messages only for verified offers. Checkout and purchasing remain disabled.

## Fast hosted polling

The repository currently runs direct scans on GitHub Actions every five minutes and on updates to `main`. A GitHub-hosted runner performs feed parsing and database work, so neither the scanner nor the bot depends on this laptop being on. The workflow can also be dispatched manually.

For one-minute polling, a Cloudflare Worker Cron Trigger can check GitHub Actions for an active scan and dispatch the workflow when one is not already running. The Worker configuration and dispatcher are included, but the Worker still needs to be deployed and given its Cloudflare secrets and variables.

Deal feeds expose polling feeds rather than push events. The active five-minute schedule is the baseline; the optional one-minute dispatcher is faster, but feed updates, GitHub runner queue time, and Telegram can still delay delivery. Polling cannot guarantee the exact instant a retailer posts an offer.

Cloudflare Workers Free includes 100,000 requests per day; this schedule uses 1,440 Cron invocations per day. Its Worker CPU is limited to 10 ms, so the dispatcher intentionally does only small API requests and leaves scanning to the hosted runner. GitHub Free includes 2,000 Actions minutes per month for private repositories, which is not enough for continuous minute-level scans. Standard runner minutes are free for public repositories. The source contains no secrets, but choosing a public repo makes the code visible.

## Secrets

Never commit `.env.local` or paste secret values into source files.

Set `DATABASE_URL` as a GitHub Actions repository secret for persistent scanning. For Telegram alerts, also set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`. A scan can run without the Telegram secrets, but verified deals will not be delivered.

- Optional: `KEEPA_API_KEY`, `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET`

Set these Cloudflare Worker secrets:

- `DATABASE_URL`
- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_CHAT_ID`
- `DEAL_ALERT_API_KEY`
- `GITHUB_DISPATCH_TOKEN` (fine-grained token with Actions read/write for this repository)

Set these non-secret Worker variables to the GitHub repository and default branch:

- `GITHUB_OWNER`
- `GITHUB_REPOSITORY`
- `GITHUB_WORKFLOW_FILE=scan.yml`
- `GITHUB_REF=main`

The Telegram bot must have an active token, and the recipient must have started a chat with it. The `/health` endpoint reports only whether secrets are present; it never returns their values.

## Run and test locally

- `npm run scan` runs one scan using `.env.local`.
- `npm run test:worker` tests the hosted API and scheduler dispatch without contacting Telegram or GitHub.
- `npm run worker:dev` runs the Worker locally and exposes the scheduled event test route.
- `npm run worker:deploy` deploys the Worker after Cloudflare credentials and Worker secrets are configured.
- GitHub Actions `workflow_dispatch` can run a scan immediately for verification.

The Worker provides `/health`, `/api/alerts`, `/api/scan`, and `/api/reports`. The existing Next.js alert endpoint remains in source for local development and compatibility.

## Verification policy

A deal is eligible only when its raw discount is at least 75%, its current price is at most €150, the offer is confirmed live, Germany delivery and new condition are explicit, and it has a stable product identifier. Market price must come from a 90-day Keepa history or an explicit MyDealz page comparator. All other candidates remain in the unverified report and are not sent as steal alerts.
