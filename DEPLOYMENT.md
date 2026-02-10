# Deployment Guide

## Environment Setup

### Local Development

1. **Root `.env`** (for CLI scraper):
   ```bash
   cp .env.example .env
   # Edit .env with your credentials
   ```

2. **Dashboard `.env.local`** (for Next.js):
   ```bash
   cd dashboard
   cp .env.example .env.local
   # Edit .env.local with your credentials
   ```

3. **Install dependencies**:
   ```bash
   pnpm install
   ```

4. **Build packages**:
   ```bash
   pnpm build:packages
   ```

## Vercel Deployment (Dashboard)

### 1. Environment Variables

Add these in Vercel Project Settings → Environment Variables:

| Variable | Value | Note |
|----------|-------|------|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://xxx.supabase.co` | Public (client-side) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `eyJhbGc...` | Public (RLS enforced) |
| `SUPABASE_SECRET_KEY` | `eyJhbGc...` | Secret (server-side only) |
| `GOOGLE_AI_API_KEY` | `AIza...` | Secret (AI agent routes) |

**Get API keys from:**
- Supabase: Dashboard → Settings → API
- Google AI: https://aistudio.google.com/app/apikey

### 2. Build Settings

```
Framework Preset: Next.js
Build Command: pnpm build
Output Directory: .next
Install Command: pnpm install
Node Version: 20.x
Root Directory: dashboard
```

### 3. Important: Monorepo Configuration

Since this is a pnpm workspace, Vercel needs to know:

1. **Root Directory**: Set to `dashboard` (not project root)
2. **Install Command**: `pnpm install` (Vercel will auto-detect workspace)
3. **Package Manager**: pnpm (auto-detected from `pnpm-lock.yaml`)

Vercel will automatically install all workspace dependencies (`@market-monitor/shared`, `@market-monitor/ai-agent`, `@market-monitor/scraper`) during build.

### 4. Playwright in Vercel

⚠️ **Important**: Playwright browsers are **NOT included** in the Vercel deployment. The AI agent's scraping functionality (`ScraperAgent.processUrl()`) will **fail on Vercel** if it tries to launch a browser.

**Solutions:**

**Option A: Disable browser scraping in production** (recommended for dashboard)
```typescript
// In dashboard API route
const agent = new ScraperAgent({
  testMode: test_mode ?? false,
  apiKey: process.env.GOOGLE_AI_API_KEY,
  disableScraping: true, // Add this flag
});
```

**Option B: Use external scraping service**
- Move scraping to a separate service (Railway, Render, AWS Lambda with container)
- Dashboard API routes only handle AI analysis of pre-scraped data

**Option C: Background job approach**
- Dashboard queues scrape requests in database
- GitHub Actions workflow polls queue and processes them
- Dashboard shows "processing..." status

### 5. Deployment Commands

**Via Vercel CLI:**
```bash
cd dashboard
vercel --prod
```

**Via GitHub:**
Connect your repository in Vercel dashboard for automatic deployments on push.

## GitHub Actions (Scheduled Scraper)

### Environment Secrets

Add these in GitHub: Repository Settings → Secrets and variables → Actions

| Secret | Value |
|--------|-------|
| `SUPABASE_URL` | `https://xxx.supabase.co` |
| `SUPABASE_SECRET_KEY` | Service role key |
| `GOOGLE_AI_API_KEY` | Gemini API key (if using AI features in scraper) |

### Manual Trigger

1. Go to Actions tab
2. Select "Daily Price Scrape"
3. Click "Run workflow"
4. Optionally specify spider name (e.g., `chaldal`)

### View Results

- Check workflow run logs
- Download `scrape-results-*.json` artifact
- Query `scrape_logs` table in Supabase for errors

## Database Migration

Run the pgvector migration in Supabase SQL Editor:

```bash
# Copy migration contents
cat migrations/005_add_pgvector_embeddings.sql
```

Paste into Supabase → SQL Editor → New Query → Run

Then regenerate types:
```bash
pnpm gen:types
```

## Testing Locally

### Test scraper:
```bash
pnpm scrape:spider -- --spider chaldal --test-mode
```

### Test dashboard:
```bash
pnpm dev
# Visit http://localhost:3000
```

### Test AI agent:
```bash
# In dashboard dev mode, use the Items page "Add Item" button
# Or call the API directly:
curl -X POST http://localhost:3000/api/ai-agent/analyze \
  -H "Content-Type: application/json" \
  -d '{"url": "https://chaldal.com/product-url", "test_mode": true}'
```

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                     GitHub Actions                          │
│  Daily Scraper (pnpm scrape:all) → Supabase price_history  │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                        Supabase                             │
│  PostgreSQL + pgvector │ RLS │ API │ Storage                │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    Vercel (Dashboard)                       │
│  Next.js App Router │ API Routes │ Server Components        │
│  ↳ /api/ai-agent/analyze (Gemini AI only, NO scraping)     │
│  ↳ /api/ai-agent/detect-source                             │
└─────────────────────────────────────────────────────────────┘
```

**Key Points:**
- **Scheduled scraping**: GitHub Actions (has Playwright installed)
- **Manual AI item creation**: Vercel API routes (no Playwright, AI-only)
- **Data storage**: Supabase (single source of truth)
- **AI embeddings**: Generated on-demand via Gemini API

## Cost Estimates

| Service | Free Tier | Cost if Exceeded |
|---------|-----------|------------------|
| Vercel | 100GB bandwidth, Unlimited API requests | $20/mo Pro |
| Supabase | 500MB DB, 2GB bandwidth | $25/mo Pro |
| Google AI Studio | 1500 requests/day (15/min) | Pay-as-you-go after |
| GitHub Actions | 2000 minutes/month | $0.008/min |

**Daily scraping cost**: ~5-10 minutes/day = $1.20-2.40/month if over free tier
