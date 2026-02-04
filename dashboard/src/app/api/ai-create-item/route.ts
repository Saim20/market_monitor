import { NextRequest, NextResponse } from 'next/server';

// Support both IPv4 and IPv6 URLs
// IPv6 format: http://[2001:db8::1]:8000
// IPv4 format: http://192.168.1.100:8000
const AI_AGENT_URL = process.env.AI_AGENT_URL || 'http://localhost:8000';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { url, raw_name, test_mode } = body;

    if (!url) {
      return NextResponse.json(
        { success: false, error: 'URL is required' },
        { status: 400 }
      );
    }

    console.log(`[AI Agent] Calling: ${AI_AGENT_URL}/process`);
    console.log(`[AI Agent] Processing URL: ${url}`);

    // Call Python AI agent API
    const response = await fetch(`${AI_AGENT_URL}/process`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ url, raw_name, test_mode }),
      // Increase timeout for remote connections
      signal: AbortSignal.timeout(30000), // 30 seconds
    });

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(data, { status: response.status });
    }

    return NextResponse.json(data);
  } catch (error: any) {
    console.error('[AI Agent] Error:', error);
    
    // Provide more detailed error messages for debugging
    let errorMessage = error.message || 'Failed to process URL';
    
    if (error.name === 'AbortError') {
      errorMessage = `AI agent connection timeout. Check if agent is running at ${AI_AGENT_URL}`;
    } else if (error.code === 'ECONNREFUSED') {
      errorMessage = `Cannot connect to AI agent at ${AI_AGENT_URL}. Is it running?`;
    } else if (error.code === 'EHOSTUNREACH') {
      errorMessage = `Cannot reach AI agent at ${AI_AGENT_URL}. Check IPv6 connectivity and firewall.`;
    }
    
    return NextResponse.json(
      {
        success: false,
        error: errorMessage,
        agent_url: AI_AGENT_URL, // Include for debugging
      },
      { status: 500 }
    );
  }
}
