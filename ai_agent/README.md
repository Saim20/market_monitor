# AI Agent for Market Monitor

Automated scraped item creation and master product linking using local LLM.

## 🎯 What It Does

1. **Scrapes product data** from Chaldal/Shwapno URLs using existing spiders
2. **AI analysis** extracts brand, category, variety, quantity using Ollama LLM  
3. **Smart matching** searches for existing master products
4. **Auto-creates** new master products if no match found
5. **Links scraped item** to master product with correct conversion factor
6. **Stores price history** for inflation tracking

## 🚀 Quick Start

### Prerequisites

1. **Ollama installed and running:**
```bash
# Install Ollama (if not already)
curl -fsSL https://ollama.com/install.sh | sh

# Start Ollama service
ollama serve

# Download model (in another terminal)
ollama pull llama3.1:8b
```

2. **Python dependencies:**
```bash
# Install AI agent requirements
pip install -r ai_agent/requirements.txt
```

3. **Environment variables:**
Make sure your `.env` file has:
```bash
SUPABASE_URL=your_supabase_url
SUPABASE_SECRET_KEY=your_secret_key
AI_AGENT_PORT=8000  # Optional, defaults to 8000
```

### Start the AI Agent Server

```bash
# Make script executable
chmod +x start_ai_agent.sh

# Start server
./start_ai_agent.sh
```

Server will run on `http://localhost:8000`

### Test from Command Line

```bash
# Activate your virtual environment first
source venv/bin/activate

# Test mode (no database writes)
python ai_agent/scraper_agent.py "https://chaldal.com/product/123" --test

# Live mode (writes to database)
python ai_agent/scraper_agent.py "https://chaldal.com/product/123"
```

### Use from Dashboard

1. Start AI agent server: `./start_ai_agent.sh`
2. Start dashboard: `cd dashboard && bun run dev`
3. Navigate to **Scraped Items** page
4. Click **🤖 AI Create** button
5. Paste product URL
6. **Toggle Test Mode ON** for first try
7. Click **Process URL**
8. Review results
9. If good, click **"Looks Good! Save to Database"**

## 🧪 Test Mode

**Always use Test Mode first!**

When Test Mode is enabled:
- ✅ Spider scrapes product page (real HTTP request)
- ✅ AI analyzes product data (uses Ollama)
- ✅ Searches existing master products
- ✅ Shows what would be created
- ❌ **Does NOT write to database**
- ❌ **Does NOT create master products**
- ❌ **Does NOT create scraped items**

This lets you verify AI analysis before committing.

## 📊 How It Works

```
URL Input
    ↓
Spider Extracts (price, quantity, stock)
    ↓
AI Analysis (brand, category, variety)
    ↓
Search Existing Master Products
    ↓
┌─────────────────────────┐
│ Match Found?            │
├─────────────────────────┤
│ YES → Link to existing  │
│ NO  → Create new master │
└─────────────────────────┘
    ↓
Create Scraped Item
    ↓
Insert Price History
    ↓
Update Content Hash (shrinkflation detection)
```

## 🤖 AI Analysis Example

**Input:**
- URL: `https://chaldal.com/aci-pure-miniket-rice-5-kg`
- Scraped quantity: 5 kg
- Scraped price: ৳450

**AI Extracts:**
```json
{
  "brand": "ACI Pure",
  "category": "Staples",
  "subcategory": "Rice",
  "variety": "Miniket",
  "processing": null,
  "origin": "local",
  "base_unit": "kg",
  "base_quantity": 5.0,
  "suggested_name": "ACI Pure Miniket Rice 5kg"
}
```

**Result:**
- Searches for: brand="ACI Pure" + subcategory="Rice" + variety="Miniket" + 5kg
- If found → Links to existing master product
- If not found → Creates new master product with suggested name

## 🔧 Configuration

### Change LLM Model

Edit `ai_agent/scraper_agent.py`:
```python
agent = ScraperAgent(model="mistral:7b")  # Use Mistral instead
```

Available models:
- `llama3.1:8b` (default, best balance)
- `llama3.1:70b` (more accurate, slower, needs 48GB RAM)
- `mistral:7b` (faster, less accurate)
- `phi3:medium` (smallest, fastest)

### Change API Port

```bash
export AI_AGENT_PORT=9000
./start_ai_agent.sh
```

Or in `.env`:
```bash
AI_AGENT_PORT=9000
```

## 📝 API Endpoints

### POST `/process`
Process a product URL and create scraped item.

**Request:**
```json
{
  "url": "https://chaldal.com/product/123",
  "raw_name": "Optional override",
  "test_mode": true
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "scraped_item_id": "uuid",
    "master_product_id": "uuid",
    "created_new_master": true,
    "analysis": {...},
    "price": 450,
    "mrp": 450,
    "test_mode": true
  }
}
```

### GET `/health`
Health check endpoint.

**Response:**
```json
{
  "status": "ok",
  "service": "ai-agent-api"
}
```

## 🐛 Troubleshooting

### "Ollama doesn't seem to be running"
```bash
# Start Ollama in a separate terminal
ollama serve
```

### "Model not found"
```bash
# Download the model
ollama pull llama3.1:8b
```

### "Connection refused to localhost:8000"
```bash
# Check if AI agent server is running
curl http://localhost:8000/health

# If not, start it
./start_ai_agent.sh
```

### AI analysis is incorrect
1. Try adding `raw_name` override in the form
2. Switch to larger model: `llama3.1:70b`
3. Check spider is extracting data correctly (test spider first)

### Slow processing (>30 seconds)
1. Use smaller model: `mistral:7b` or `phi3:medium`
2. Increase CPU cores for Ollama
3. Use GPU acceleration (install CUDA/ROCm)

## 🔐 Security Notes

- **Local LLM only** - no data sent to external APIs
- **Test mode recommended** - always verify before saving
- **API runs locally** - not exposed to internet by default
- **CORS enabled** - only for localhost dashboard access

## 📚 Architecture

```
dashboard (Next.js)
    ↓ HTTP POST
ai_agent/api_server.py (Flask)
    ↓
ai_agent/scraper_agent.py (LangChain + Ollama)
    ↓
market_monitor/spiders/ (Scrapy)
    ↓
market_monitor/db/client.py (Supabase)
```

## 🚀 Performance Tips

1. **First run is slow** (~20-30s) - model loads into memory
2. **Subsequent runs are faster** (~5-10s) - model cached
3. **Use Test Mode** - same speed, no DB overhead
4. **Batch processing** - use Python script for multiple URLs
5. **GPU acceleration** - 5-10x faster with CUDA

## 📦 Dependencies

- `langchain-ollama` - LLM integration
- `flask` - API server
- `flask-cors` - CORS support
- `requests` - HTTP client
- `python-dotenv` - Environment variables

All existing Scrapy/Supabase dependencies reused.

## 🎓 Next Steps

1. **Batch processing** - Process multiple URLs from CSV
2. **Image recognition** - Extract barcodes from product images
3. **Price prediction** - Forecast future prices with historical data
4. **Auto-categorization** - Train custom model on your product catalog

## 💡 Tips

- Always test with Test Mode first
- AI works best with clear product names
- Manual override available for edge cases
- Review suggested names before saving
- One URL at a time (parallel processing TODO)
