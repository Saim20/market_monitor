"""
Flask API server for AI Agent.
Provides HTTP endpoints for the dashboard to interact with the scraper agent.
"""

import os
import sys
import logging
from flask import Flask, request, jsonify
from flask_cors import CORS

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from ai_agent.scraper_agent import ScraperAgent

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

app = Flask(__name__)
CORS(app)  # Enable CORS for Next.js frontend

# Store agent instance
agent = None


@app.route('/health', methods=['GET'])
def health():
    """Health check endpoint."""
    return jsonify({'status': 'ok', 'service': 'ai-agent-api'})


@app.route('/process', methods=['POST'])
def process_url():
    """
    Process a product URL and create scraped item.
    
    Request body:
        {
            "url": "https://chaldal.com/...",
            "raw_name": "Optional product name override",
            "test_mode": true/false (default: false)
        }
    
    Response:
        {
            "success": true,
            "data": {
                "scraped_item_id": "uuid",
                "master_product_id": "uuid",
                "created_new_master": bool,
                "analysis": {...},
                "price": float,
                "mrp": float,
                "test_mode": bool
            }
        }
    """
    try:
        data = request.get_json()
        
        if not data or 'url' not in data:
            return jsonify({
                'success': False,
                'error': 'Missing required field: url'
            }), 400
        
        url = data['url']
        raw_name = data.get('raw_name')
        test_mode = data.get('test_mode', False)
        
        logger.info(f"Processing URL: {url} (test_mode={test_mode})")
        
        # Initialize agent with test mode setting
        global agent
        agent = ScraperAgent(test_mode=test_mode)
        
        # Process the URL
        result = agent.process_url(url, raw_name)
        
        return jsonify({
            'success': True,
            'data': result
        })
        
    except Exception as e:
        logger.error(f"Error processing URL: {str(e)}", exc_info=True)
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500


@app.route('/detect-source', methods=['POST'])
def detect_source():
    """
    Detect which source a URL belongs to.
    
    Request body:
        {
            "url": "https://chaldal.com/..."
        }
    
    Response:
        {
            "success": true,
            "source": "chaldal" or "shwapno" or null
        }
    """
    try:
        data = request.get_json()
        
        if not data or 'url' not in data:
            return jsonify({
                'success': False,
                'error': 'Missing required field: url'
            }), 400
        
        url = data['url']
        
        # Initialize agent if not already done
        global agent
        if not agent:
            agent = ScraperAgent(test_mode=True)
        
        source = agent.detect_source(url)
        
        return jsonify({
            'success': True,
            'source': source
        })
        
    except Exception as e:
        logger.error(f"Error detecting source: {str(e)}", exc_info=True)
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500


if __name__ == '__main__':
    # Load environment variables
    from dotenv import load_dotenv
    env_file = os.path.join(os.path.dirname(os.path.dirname(__file__)), '.env')
    if os.path.exists(env_file):
        load_dotenv(env_file)
        logger.info("Loaded .env file")
    
    # Run server
    port = int(os.environ.get('AI_AGENT_PORT', 8000))
    host = os.environ.get('AI_AGENT_HOST', '::')  # '::' binds to both IPv4 and IPv6
    use_production = os.environ.get('AI_AGENT_PRODUCTION', 'false').lower() == 'true'
    
    logger.info(f"Starting AI Agent API server on {host}:{port}")
    logger.info(f"  Mode: {'Production (Waitress)' if use_production else 'Development (Flask)'}")
    logger.info(f"  Access: http://[{host}]:{port}" if ':' in host else f"  Access: http://{host}:{port}")
    logger.info("  Dashboard can connect to: http://localhost:8000")
    
    if use_production:
        # Production mode: Use Waitress WSGI server
        # Better for external access and concurrent connections
        from waitress import serve
        logger.info("🚀 Starting production server with Waitress...")
        serve(app, host=host, port=port, threads=4, _quiet=False)
    else:
        # Development mode: Use Flask development server
        logger.info("⚠️  Development mode - not recommended for production use")
        app.run(host=host, port=port, debug=True)
