# Dashboard API Routes

All API routes are Next.js API routes that proxy requests to the external AI Agent service.

## Available Routes

### POST `/api/ai-create-item`
Analyzes a product URL and creates a scraped item in the database.

**Request:**
```json
{
  "url": "https://chaldal.com/product-page",
  "raw_name": "Optional product name",
  "test_mode": false
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "scraped_item": { /* created item */ },
    "brand": { /* brand info */ },
    "subcategory": { /* category info */ }
  },
  "duration_ms": 1234
}
```

**Error Response:**
```json
{
  "success": false,
  "error": "Error message",
  "errorCode": "TIMEOUT" | "PROCESSING_ERROR",
  "duration": 1234
}
```

### POST `/api/ai-agent/analyze`
Direct proxy to AI agent `/analyze` endpoint (same functionality as `/api/ai-create-item`).

### POST `/api/ai-agent/detect-source`
Detects which e-commerce source a URL belongs to.

**Request:**
```json
{
  "url": "https://chaldal.com/some-product"
}
```

**Response:**
```json
{
  "source": "chaldal",
  "name": "Chaldal"
}
```

## Environment Variables

**Required:**
- `AI_AGENT_URL` - Base URL of the AI Agent service (e.g., `https://your-app.onrender.com`)
  - **DO NOT include `/analyze` path**
  - Production: Your Render URL
  - Development: `http://localhost:3000`

**Optional:**
- `SUPABASE_SECRET_KEY` - For server-side database operations

## Error Handling

All routes include:
- ✅ Content-Type validation (ensures JSON responses)
- ✅ Timeout handling (2 minutes to allow for service wake-up)
- ✅ Detailed error messages with error codes
- ✅ Request duration logging

## Common Errors

### JSON Parse Error
**Symptom:** `SyntaxError: JSON.parse: unexpected character at line 1 column 1`

**Causes:**
1. AI Agent service is down or unreachable
2. `AI_AGENT_URL` is incorrect or missing
3. Service is waking up from sleep (Render free tier)

**Solution:**
1. Check service health: `curl $AI_AGENT_URL/health`
2. Verify environment variable in Vercel
3. Wait 60 seconds and retry (first request after sleep)

### Timeout Error
**Symptom:** `errorCode: "TIMEOUT"`

**Cause:** AI Agent service is waking up (Render free tier sleeps after 15 min)

**Solution:** 
- Wait 30-60 seconds for service to wake up
- Retry the request
- Consider using keep-alive ping to prevent sleep

## Architecture

```
Browser → Next.js Dashboard → API Routes → AI Agent Service (Render)
                                              ↓
                                        Supabase Database
```

API routes exist to:
1. Hide `AI_AGENT_URL` from client (security)
2. Handle HTTPS → HTTP proxying if needed
3. Add logging and error handling
4. Validate and transform requests/responses
