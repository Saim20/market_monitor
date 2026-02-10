# Free Deployment Options

## Architecture: Split Services

**Dashboard (Vercel)** + **AI Agent API (Render)** = **$0/month**

Both services stay within generous free tiers.

---

## Render (Recommended - Best Free Option)

**Free Tier**: 750 hours/month, 512MB RAM, 1GB disk, **auto-sleep**

⚠️ **Railway free tier is limited to 30 days** - Use Render instead!

### Why Render?

- ✅ **Truly free forever** (not a trial)
- ✅ **Auto-sleep after 15min** = effectively unlimited hours
- ✅ **Automatic HTTPS** and custom domains
- ✅ **Built-in CI/CD** from GitHub
- ✅ **750 hours** covers constant use for 31+ days
- ⚠️ **30-60s wake-up** on first request after sleep

### Setup

1. **Create Render account**: https://render.com (free with GitHub)

2. **Create new Web Service** from GitHub repo

3. **Render auto-detects `render.yaml`** with all settings

4. **Set environment variables** in Render dashboard:
   ```
   SUPABASE_URL=https://xxx.supabase.co
   SUPABASE_SECRET_KEY=your-service-key
   GOOGLE_AI_API_KEY=your-gemini-key
   ```

5. **Deploy** - Service will be live at `https://your-app.onrender.com`

6. **Auto-sleep**: Service sleeps after 15min idle, wakes on request (30-60s delay)

7. **Keep-alive (optional)**: Use cron-job.org to ping `/health` every 14min to prevent sleep

---

## Railway (30-Day Trial Only)

**Free Tier**: $5 credit for 30 days, then requires payment

⚠️ **Not recommended for long-term free hosting** - Railway changed to trial-only model.

After 30 days, you must either:
- Upgrade to paid ($5/mo minimum)
- Switch to another service (Render recommended)

### If you still want to use Railway:

1. **Create Render account**: https://render.com (free)

2. **Create new Web Service** from GitHub repo
ailway account**: https://railway.app

2. **Deploy from GitHub** - Railway detects `railway.json`

3. **Add environment variables** (same as Render)

4. **Note**: After 30 days, requires payment or service stops

---

## GitHub Actions (Fully Serverless - No External Service)

**Free Tier**: 2000 minutes/month

Use existing GitHub Actions for **queue-baseminutes
3. **Processes** queued items with Playwright + AI
4. **Updates** results in database

**Pros**: Zero external services, uses existing infrastructure
**Cons**: 5min delay, not real-time

---

## Implementation: Standalone AI Agent API

Create a simple Express server for Railway/Render:

**File: `packages/ai-agent/server.js`**

```javascript
import express from 'express';
import { ScraperAgent } from './dist/index.js';

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;

// Health check for Railway/Render
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// AI agent endpoint
app.post('/analyze', async (req, res) => {
  const { url, raw_name, test_mode } = req.body;

  if (!url) {
    return res.status(400).json({ success: false, error: 'URL required' });
  }

  const agent = new ScraperAgent({
    testMode: test_mode ?? false,
    apiKey: process.env.GOOGLE_AI_API_KEY,
  });

  try {
    const result = await agent.processUrl(url, raw_name);
    res.json({ success: true, data: result });
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ success: false, error: error.message });
  } finally {
    await agent.close();
  }
});

// Source detection
app.post('/detect-source', async (req, res) => {
  const { url } = req.body;
  
  if (url.includes('chaldal.com')) {
    return res.json({ source: 'chaldal' });
  }
  if (url.includes('shwapno.com')) {
    return res.json({ source: 'shwapno' });
  }
  
  res.status(400).json({ error: 'Unknown source' });
});

app.listen(PORT, () => {
  console.log(`AI Agent API running on port ${PORT}`);
});
```

**Update `packages/ai-agent/package.json`:**

```json
{
  "type": "module",
  "dependencies": {
    "express": "^4.18.2"
  },
  "scripts": {
    "start": "node server.js"
  }
}
```

---

## Dashboard Integration

Update Vercel dashboard to call external AI agent:

**File: `dashboard/src/app/api/ai-agent/analyze/route.ts`**

```typescript
export async function POST(req: NextRequest) {
  const body = await req.json();
  const { url, raw_name, test_mode } = body;

  // Call Railway/Render AI agent API instead of local
  const AI_AGENT_URL = process.env.AI_AGENT_URL || 'http://localhost:3000';
  
  const response = await fetch(`${AI_AGENT_URL}/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, raw_name, test_mode }),
  });

  const result = await response.json();
  return NextResponse.json(result);
}
```

**Add to Vercel environment variables:**
```
AI_AGENT_URL=https://your-app.railway.app
```

---

## Cost Comparison

| Service | Free Tier | Sufficient For? |
|---------|-----------|-----------------|
| **Vercel** | 100GB bandwidth, unlimited functions | ✅ Dashboard |
| **Railway** | 500 hrs/month (24/7 = 720hrs) | ✅ ~70% uptime |
| **Render** | 750 hrs/mLimitations | Best For |
|---------|-----------|-------------|----------|
| **Render** | 750 hrs/month + auto-sleep | 30-60s wake-up delay | ✅ Long-term free hosting |
| **Railway** | $5 credit (30 days only) | ⚠️ Becomes paid after trial | Testing/short-term |
| **GitHub Actions** | 2000 min/month | Not real-time (queue-based) | Batch processing |
| **Vercel** | 100GB bandwidth, unlimited functions | ✅ Dashboard only | Static + API |
| **Supabase** | 500MB DB, 2GB bandwidth | ✅ Most use cases | Database |
| **Google AI** | 1500 requests/day | ✅ 45k/month | AI/embeddings |

**Recommended stack for $0/month forever**: **Render + Vercel + Supabase + Google AI**

### Low traffic (<100 AI requests/day)
→ **Render** (auto-sleeps, wakes on de - Use Render Free
→ **Render** with auto-sleep (accept 30-60s first-request delay)

### Medium traffic (100-1000/day) - Use Render Free + Keep-Alive
→ **Render** + cron-job.org ping every 14min (stays awake 24/7)

### High traffic (1000+/day) - Upgrade Needed
→ **Render Paid** ($7/mo) or **Railway** ($5/mo) for always-on performance

### Batch processing only - Use GitHub Actions
→ **GitHub Actions** with queue (no external service needed)

---

## Render Quick Start

```bash
# 1. Push code to GitHub
git push origin main

# 2. Visit render.com and connect GitHub

# 3. Create new Web Service from your repo
# Render auto-detects render.yaml

# 4. Add environment variables in dashboard:
SUPABASE_URL=...
SUPABASE_SECRET_KEY=...
GOOGLE_AI_API_KEY=...

# 5. Deploy - Done!
```

Your AI agent will be live at: `https://your-app.onrender.com`

**First request**: 30-60s (waking from sleep)  
**Subsequent requests**: Fast (~2-5s)

---

## Handling Auto-Sleep (Render)

### Option 1: Accept the Delay
For low-traffic admin tools, 30-60s wait is fine.

### Option 2: Keep-Alive Ping
Set up a free cron job to prevent sleep:

1. Visit https://cron-job.org (free account)
2. Create new cron job:
   - URL: `https://your-app.onrender.com/health`
   - Schedule: Every 14 minutes
   - Method: GET
3. Service stays awake 24/7 (within 750hr free tier)

### Option 3: Upgrade to Paid ($7/mo)
Always-on, no sleep, better performance.

---

## Railway Quick Start (30-Day Trial)

If you want to try Railway despite the 30-day limit:
```bash
# Install Railway CLI
npm i -g @railway/cli

# Login
railway login

# Link project
railway link

# Deploy
railway up
```

Your AI agent will be live at: `https://your-app.railway.app`

No Docker, no config files needed - Railway auto-detects pnpm workspace!
