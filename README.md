# Competitor Price Intelligence & Internal Digest

An end-to-end automation that monitors competitor product prices, generates AI-powered insights, sends instant Slack alerts for significant drops, and delivers a weekly email digest reviewed via a web dashboard.

## What it does

- **Scrapes** competitor product pages every 6 hours using Playwright (headless Chromium)
- **Detects** price changes and compares against the previous recorded price
- **Generates** a one-sentence analyst insight using Claude AI (Haiku model)
- **Alerts** the team instantly on Slack if a price drops by 10% or more
- **Queues** smaller changes for a weekly email digest
- **Dashboard** lets you review and edit the AI-drafted digest before sending
- **Tracks** email engagement (opens and clicks) via SendGrid webhooks
- **MCP Server** exposes all data to Claude Desktop so you can query price history in natural language

## Tech stack

| Layer | Technology |
|---|---|
| Scraping | Playwright (headless Chromium) |
| Database | SQLite via Node.js built-in `node:sqlite` |
| AI Insights | Anthropic Claude (Haiku for insights, Sonnet for digest drafting) |
| Alerts | Slack Incoming Webhooks |
| Email | SendGrid API |
| Dashboard | Node.js HTTP server |
| Scheduling | cron-job.org → `/scrape` HTTP endpoint |
| AI Query Interface | Model Context Protocol (MCP) server |
| Language | TypeScript (ESM) |

## Project structure

```
src/
  scraper/      # Playwright scraper + price extraction
  diff/         # Price change detection and Claude insight generation
  alerts/       # Slack webhook integration
  digest/       # Weekly digest drafting with Claude Sonnet
  email/        # SendGrid email sending
  dashboard/    # HTTP server: review dashboard + webhook receiver
  db/           # SQLite schema and connection
mcp/
  server.ts     # MCP server exposing 4 query tools to Claude Desktop
```

## Setup

1. Clone the repo and install dependencies:
   ```bash
   npm install
   npx playwright install chromium
   ```

2. Copy `.env.example` to `.env` and fill in your credentials:
   ```bash
   cp .env.example .env
   ```

3. Initialise the database:
   ```bash
   npm run db:init
   ```

4. Add a recipient to the database (replace with your details):
   ```bash
   node -e "
   import('./src/db/db.js').then(({ db }) => {
     db.prepare(\"INSERT INTO recipients (name, email) VALUES (?, ?)\").run('Your Name', 'you@example.com');
     console.log('Recipient added');
   });
   "
   ```

## Running locally

```bash
# Run a price scrape manually
npm run scrape

# Start the review dashboard (http://localhost:3000)
npm run dev

# Start the MCP server (for Claude Desktop)
npm run mcp
```

## Environment variables

See `.env.example` for the full list. Key variables:

| Variable | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Claude AI for insights and digest drafting |
| `SLACK_WEBHOOK_URL` | Instant price drop alerts |
| `EMAIL_API_KEY` | SendGrid for weekly digest emails |
| `SCRAPE_SECRET` | Protects the `/scrape` HTTP endpoint |
| `DEFAULT_DROP_THRESHOLD` | Price drop % that triggers a Slack alert (default: 0.10 = 10%) |

## How the alert threshold works

Each product can have its own `price_threshold_pct` stored in the database. If not set, it falls back to `DEFAULT_DROP_THRESHOLD` in `.env`. A price drop at or above this percentage triggers an immediate Slack alert. Smaller changes are queued for the weekly digest.

## MCP Tools (Claude Desktop)

Connect the MCP server to Claude Desktop to query your data in natural language:

- `get_price_history` — price trend for a product over N days
- `get_price_changes` — all changes detected in the last N days
- `get_digest_queue` — items waiting to be included in the next digest
- `get_engagement_stats` — open and click rates for sent digests
