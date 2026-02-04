import { NextRequest, NextResponse } from 'next/server';

// Support both IPv4 and IPv6 URLs
// IPv6 format: http://[2001:db8::1]:8000
// IPv4 format: http://192.168.1.100:8000
const AI_AGENT_URL = process.env.AI_AGENT_URL || 'http://localhost:8000';

// Helper function to retry fetch with exponential backoff
async function fetchWithRetry(
  url: string,
  options: RequestInit,
  maxRetries: number = 3
): Promise<Response> {
  let lastError: Error | null = null;
  
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const response = await fetch(url, options);
      return response;
    } catch (error: any) {
      lastError = error;
      
      // Don't retry on timeout or if it's the last attempt
      if (error.name === 'AbortError' || attempt === maxRetries - 1) {
        throw error;
      }
      
      // Exponential backoff: 1s, 2s, 4s
      const delay = Math.pow(2, attempt) * 1000;
      console.log(`[AI Agent] Retry ${attempt + 1}/${maxRetries} after ${delay}ms...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  
  throw lastError;
}

export async function POST(req: NextRequest) {
  const startTime = Date.now();
  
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
    console.log(`[AI Agent] Mode: ${test_mode ? 'TEST' : 'PRODUCTION'}`);

    // Call Python AI agent API with retry logic
    // Use 90 second timeout for scraping + LLM processing
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 90000);
    
    try {
      const response = await fetchWithRetry(
        `${AI_AGENT_URL}/process`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ url, raw_name, test_mode }),
          signal: controller.signal,
          // Disable keep-alive for better IPv6 compatibility
          keepalive: false,
        },
        3 // Max 3 retries
      );

      clearTimeout(timeoutId);
      
      const data = await response.json();
      const duration = Date.now() - startTime;
      
      console.log(`[AI Agent] Request completed in ${duration}ms`);

      if (!response.ok) {
        console.error(`[AI Agent] Error response:`, data);
        return NextResponse.json(data, { status: response.status });
      }

      return NextResponse.json(data);
    } finally {
      clearTimeout(timeoutId);
    }
  } catch (error: any) {
    const duration = Date.now() - startTime;
    console.error(`[AI Agent] Error after ${duration}ms:`, error);
    
    // Provide more detailed error messages for debugging
    let errorMessage = error.message || 'Failed to process URL';
    let errorCode = 'UNKNOWN_ERROR';
    
    if (error.name === 'AbortError') {
      errorMessage = `AI agent request timeout after 90 seconds. The scraping or AI processing took too long. Agent URL: ${AI_AGENT_URL}`;
      errorCode = 'TIMEOUT';
    } else if (error.code === 'ECONNREFUSED') {
      errorMessage = `Cannot connect to AI agent at ${AI_AGENT_URL}. Is it running? Check: (1) Server is started, (2) Port 8000 is open, (3) Firewall allows connections`;
      errorCode = 'CONNECTION_REFUSED';
    } else if (error.code === 'EHOSTUNREACH' || error.code === 'ENETUNREACH') {
      errorMessage = `Cannot reach AI agent at ${AI_AGENT_URL}. Network unreachable. For IPv6: (1) Verify IPv6 is enabled, (2) Check firewall rules, (3) Ensure no ISP blocks`;
      errorCode = 'HOST_UNREACHABLE';
    } else if (error.code === 'ENOTFOUND') {
      errorMessage = `DNS lookup failed for ${AI_AGENT_URL}. Check the URL is correct.`;
      errorCode = 'DNS_ERROR';
    } else if (error.cause) {
      errorMessage = `Network error: ${error.cause.message || error.cause}`;
      errorCode = 'NETWORK_ERROR';
    }
    
    return NextResponse.json(
      {
        success: false,
        error: errorMessage,
        error_code: errorCode,
        agent_url: AI_AGENT_URL,
        duration_ms: duration,
      },
      { status: 500 }
    );
  }
}
