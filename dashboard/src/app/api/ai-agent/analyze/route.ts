import { NextRequest, NextResponse } from "next/server";

/**
 * AI Agent API route - proxies requests to external AI agent service.
 * 
 * In production: Calls Railway/Render service with Playwright support
 * In development: Can call local server or external service
 *
 * POST /api/ai-agent/analyze
 * Body: { url: string, raw_name?: string, test_mode?: boolean }
 */
export async function POST(req: NextRequest) {
  const startTime = Date.now();

  try {
    const body = await req.json();
    const { url, raw_name, test_mode } = body;

    if (!url) {
      return NextResponse.json(
        { success: false, error: "URL is required" },
        { status: 400 },
      );
    }

    // External AI agent service (Railway/Render with Playwright)
    const aiAgentUrl = process.env.AI_AGENT_URL || "http://localhost:3000";
    
    console.log(`[AI Agent Proxy] Forwarding to: ${aiAgentUrl}`);
    console.log(`[AI Agent Proxy] URL: ${url}, Mode: ${test_mode ? "TEST" : "PRODUCTION"}`);

    const response = await fetch(`${aiAgentUrl}/analyze`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ url, raw_name, test_mode }),
    });

    const result = await response.json();
    const duration = Date.now() - startTime;

    if (!response.ok) {
      console.error(`[AI Agent Proxy] Error after ${duration}ms:`, result);
      return NextResponse.json(result, { status: response.status });
    }

    console.log(`[AI Agent Proxy] Success in ${duration}ms`);
    return NextResponse.json(result);
  } catch (error: any) {
    const duration = Date.now() - startTime;
    console.error(`[AI Agent Proxy] Error after ${duration}ms:`, error);

    return NextResponse.json(
      {
        success: false,
        error: error.message || "Failed to contact AI agent service",
        errorCode: error.name === "AbortError" ? "TIMEOUT" : "PROCESSING_ERROR",
        duration,
      },
      { status: 500 },
    );
  }
}
