#!/usr/bin/env bash
# Start AI Agent API Server

echo "🚀 Starting AI Agent API Server..."
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# Check if Ollama is running
if ! curl -s http://localhost:11434/api/tags > /dev/null 2>&1; then
    echo "⚠️  Warning: Ollama doesn't seem to be running"
    echo "   Start it with: ollama serve"
    echo ""
fi

# Check if model is downloaded
if ! ollama list | grep -q "llama3.1:8b"; then
    echo "⚠️  Warning: llama3.1:8b model not found"
    echo "   Download it with: ollama pull llama3.1:8b"
    echo ""
fi

# Activate virtual environment if it exists
if [ -d "venv" ]; then
    echo "📦 Activating virtual environment..."
    source venv/bin/activate
fi

# Install dependencies if needed
if ! python -c "import flask" 2>/dev/null; then
    echo "📦 Installing dependencies..."
    pip install -r ai_agent/requirements.txt
fi

# Load .env file to get AI_AGENT_HOST if set
if [ -f .env ]; then
    export $(grep -v '^#' .env | grep AI_AGENT_HOST | xargs)
fi

# Set default port and host if not specified
export AI_AGENT_PORT=${AI_AGENT_PORT:-8000}
export AI_AGENT_HOST=${AI_AGENT_HOST:-"::"}

echo ""
echo "✅ Starting server on ${AI_AGENT_HOST}:${AI_AGENT_PORT}"
echo "   Dashboard API endpoint: http://localhost:$AI_AGENT_PORT/process"
echo "   Health check: http://localhost:$AI_AGENT_PORT/health"
echo ""
if [ "$AI_AGENT_HOST" = "::" ]; then
    echo "   🌐 Dual-stack mode (IPv4 + IPv6):"
    echo "      IPv4: http://0.0.0.0:$AI_AGENT_PORT"
    echo "      IPv6: http://[::]:$AI_AGENT_PORT"
    echo ""
    echo "   💡 To bind to a specific IPv6 address:"
    echo "      Add to .env: AI_AGENT_HOST=your:ipv6:address"
else
    echo "   🌐 Access via: http://[$AI_AGENT_HOST]:$AI_AGENT_PORT"
fi
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

# Start the server
python ai_agent/api_server.py
