# Quick Start: Free Deployment with Render

## Total Cost: $0/month

**Dashboard** → Vercel (free)  
**AI Agent** → Render (free)  
**Database** → Supabase (free)  
**AI** → Google AI Studio (free)

---

## Step 1: Render - AI Agent Service (5 minutes)

### 1.1 Create Render Account
- Visit https://render.com
- Sign up with GitHub (free)

### 1.2 Deploy from GitHub

1. Click **"New +"** → **"Web Service"**
2. Connect your GitHub account
3. Select `Saim20/market_monitor` repository
4. Render auto-detects `render.yaml` config

### 1.3 Configure Service

**Render auto-detects `render.yaml`** which installs Playwright automatically.

**If manual configuration needed:**
- **Name**: `market-monitor-ai-agent`
- **Region**: Choose closest to your users (Singapore for Bangladesh)
- **Branch**: `main`
- **Build Command**: 
  ```
  pnpm install --no-frozen-lockfile && pnpm --filter @market-monitor/shared run build && pnpm --filter @market-monitor/scraper run build && pnpm --filter @market-monitor/ai-agent run build && npx playwright install chromium
  ```
- **Start Command**: 
  ```
  cd packages/ai-agent && node server.js
  ```
- **Plan**: Free

⚠️ **Important**: `npx playwright install chromium` runs after build (no `--with-deps` needed)

### 1.4 Add Environment Variables

In Render dashboard → Environment tab, add:

```
SUPABASE_URL=https://qatmgnhnmzgngpppvrxj.supabase.co
SUPABASE_SECRET_KEY=<your-service-role-key>
GOOGLE_AI_API_KEY=<your-gemini-key>
```

### 1.5 Get Your Render URL

After deployment completes (~5-7 min first time):
- Your URL: `https://market-monitor-ai-agent.onrender.com`
- Test: `curl https://market-monitor-ai-agent.onrender.com/health`

⚠️ **Note**: 
- Free tier services sleep after 15 minutes of inactivity
- First request after sleep takes ~30-60 seconds to wake up

✅ **Render is live!**

---

## Step 2: Vercel - Dashboard (3 minutes)

### 2.1 Import Project

1. Visit https://vercel.com
2. Click **"Add New"** → **"Project"**
3. Import `Saim20/market_monitor`
4. Set **Root Directory**: `dashboard`

### 2.2 Add Environment Variables

```
NEXT_PUBLIC_SUPABASE_URL=https://qatmgnhnmzgngpppvrxj.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-anon-key>
SUPABASE_SECRET_KEY=<your-service-role-key>
AI_AGENT_URL=https://market-monitor-ai-agent.onrender.com
```

**Important**: Replace with your actual Render URL from Step 1.5

### 2.3 Deploy

Click **"Deploy"** - Vercel builds automatically (~2 min)

✅ **Dashboard is live!**

---

## Step 3: Test the Integration

### Test AI Agent directly:
```bash
curl -X POST https://market-monitor-ai-agent.onrender.com/analyze \
  -H "Content-Type: application/json" \
  -d '{"url": "https://chaldal.com/aci-pure-miniket-rice-premium-5-kg", "test_mode": true}'
```

⏱️ **First request**: May take 30-60s if service was sleeping  
⚡ **Subsequent requests**: Fast (~2-5s)

### Test via Dashboard:
1. Visit your Vercel URL: `https://your-project.vercel.app`
2. Navigate to **Items** page
3. Click **"Add Item"** button
4. Paste a product URL
5. Wait ~60s on first use (service wake-up time)

---

## Architecture

```
┌──────────────────────────────────────────────────────────┐
│  User Browser                                            │
│    ↓                                                     │
│  Vercel (Dashboard - Next.js)                           │
│    ├─ Static pages (free)                               │
│    └─ API routes proxy to Render                        │
│         ↓                                                │
│    Render (AI Agent - Express + Playwright)             │
│         ├─ Scrapes product pages                        │
│         ├─ Calls Gemini AI                              │
│         └─ Writes to Supabase                           │
│              ↓                                           │
│         Supabase (Database + pgvector)                  │
└──────────────────────────────────────────────────────────┘
```

---

## Free Tier Limits

| Service | Free Tier | Your Usage | OK? |
|---------|-----------|------------|-----|
| **Render** | 750 hours/month + auto-sleep | Only active when used | ✅ Unlimited with sleep |
| **Vercel** | 100GB bandwidth | <1GB for dashboard | ✅ More than enough |
| **Supabase** | 500MB DB, 2GB bandwidth | ~50MB DB, <500MB data | ✅ Plenty of room |
| **Google AI** | 1500 requests/day | ~10-50/day | ✅ Very comfortable |

**Render auto-sleep = Perfect for free tier**
- Service sleeps after 15 min inactivity
- Wakes automatically on first request
- 750 hours covers ~31 days of constant use
- With auto-sleep, effectively unlimited

---

## Handling the 30-60s Wake-Up Delay

### Option 1: Show Loading State (Recommended)
In your dashboard UI, show "Waking up service..." message on first request.

### Option 2: Keep-Alive Ping
Add a scheduled task to ping your service every 14 minutes:
- Use cron-job.org (free)
- Set up: `GET https://your-app.onrender.com/health` every 14 minutes
- Service stays awake 24/7

### Option 3: Accept the Delay
For low-traffic admin dashboards, 30-60s wait is acceptable.

---

## Local Development

### Terminal 1: Run AI Agent locally
```bash
cd packages/ai-agent
pnpm install
pnpm build
node server.js
# Runs on http://localhost:3000
```

### Terminal 2: Run Dashboard
```bash
cd dashboard
pnpm dev
# Runs on http://localhost:3001 (Next.js auto-increments port)
```

Dashboard automatically proxies AI requests to `AI_AGENT_URL=http://localhost:3000`

---

## Troubleshooting

### JSON Parse Error in Dashboard
**Error:** `SyntaxError: JSON.parse: unexpected character at line 1 column 1`

**Cause:** The `/api/ai-create-item` API route is returning HTML (404 page) instead of JSON, or the AI agent service is unavailable.

**Solutions:**
1. **Check AI Agent is running:**
   ```bash
   curl https://your-render-app.onrender.com/health
   # Should return: {"status":"ok","service":"market-monitor-ai-agent"}
   ```

2. **Verify `AI_AGENT_URL` environment variable:**
   - In Vercel dashboard → Settings → Environment Variables
   - Should be: `AI_AGENT_URL=https://your-render-app.onrender.com`
   - **Do NOT include `/analyze` path** - just the base URL
   - After changing, redeploy: Deployments → ⋯ → Redeploy

3. **Check for missing API route:**
   - File should exist: `dashboard/src/app/api/ai-create-item/route.ts`
   - If missing, the dashboard will return 404 HTML

4. **Wait for service wake-up (first request only):**
   - Render free tier sleeps after 15 min inactivity
   - First request takes 30-60 seconds to wake up
   - Shows as timeout or JSON parse error
   - Solution: Wait and retry after 60 seconds

### Render build fails
- Check build logs in Render dashboard
- Common issue: Missing environment variables
- Fix: Add all required vars from Step 1.4
- Try manual deploy: Dashboard → Manual Deploy

### "Failed to contact AI agent service"
- Check Render service is running: `curl https://your-app.onrender.com/health`
- Wait 60s if service was sleeping
- Check `AI_AGENT_URL` in Vercel matches Render URL
- Check Render logs for errors

### Playwright "Executable doesn't exist" Error
**Error**: `Executable doesn't exist at /opt/render/.cache/ms-playwright/...`

**Cause**: Playwright browsers not installed during build

**Solution**: Build command must include `npx playwright install chromium`
- Already configured in `render.yaml`
- **If you see this error**: 
  1. Go to Render dashboard → Your service → Settings
  2. Check Build Command ends with: `&& npx playwright install chromium`
  3. Manual Deploy → Clear build cache & deploy
  4. Wait 5-7 minutes for rebuild

**Why no `--with-deps`?** Render's Ubuntu image already has required system libraries

### Service keeps sleeping
- Expected behavior on free tier
- Use keep-alive ping (Option 2 above) if needed
- Or upgrade to paid plan ($7/mo) for always-on

### Vercel build fails
- Check `Root Directory` is set to `dashboard`
- Check pnpm-lock.yaml exists in root
- Vercel auto-detects pnpm workspace

---

## Monitoring

### Render Logs
Render dashboard → Logs tab → Live tail

### Vercel Logs
Vercel dashboard → Deployments → Click deployment → Functions logs

### Supabase Logs
Supabase dashboard → Logs → All logs

---

## Upgrade Paths (When Free Tier Insufficient)

### Render Paid ($7/mo)
- Always-on (no sleep)
- 512MB RAM, 1GB disk
- Better performance

### Railway ($5/mo)
- Unlimited hours (but only 30-day trial on free)
- 8GB RAM, 100GB disk
- No sleep

### Self-hosted ($5-10/mo)
- Any VPS with Docker
- Full control, unlimited resources

---

## Next Steps

1. ✅ Render deployed
2. ✅ Vercel deployed
3. ⬜ Run database migration: `migrations/005_add_pgvector_embeddings.sql`
4. ⬜ Test AI agent with product URLs (wait 60s on first request)
5. ⬜ Set up GitHub Actions for scheduled scraping
6. ⬜ Regenerate types: `pnpm gen:types`
7. ⬜ Optional: Set up keep-alive ping to prevent sleep

**Total setup time: ~10 minutes**  
**Total cost: $0/month**  
**Ready for production!** 🚀
