import { NextRequest, NextResponse } from "next/server";

/**
 * AI Create Item API route - analyzes URL and creates scraped item.
 * 
 * POST /api/ai-create-item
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

    // External AI agent service (Render with Playwright)
    const aiAgentUrl = process.env.AI_AGENT_URL || "http://localhost:3000";
    
    console.log(`[AI Create Item] Forwarding to: ${aiAgentUrl}`);
    console.log(`[AI Create Item] URL: ${url}, Mode: ${test_mode ? "TEST" : "PRODUCTION"}`);

    const response = await fetch(`${aiAgentUrl}/analyze`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ url, raw_name, test_mode }),
      // Add timeout to handle Render wake-up delay
      signal: AbortSignal.timeout(120000), // 2 minutes
    });

    // Check if response is JSON
    const contentType = response.headers.get("content-type");
    if (!contentType?.includes("application/json")) {
      const text = await response.text();
      console.error(`[AI Create Item] Non-JSON response:`, text.slice(0, 200));
      throw new Error(`AI agent returned non-JSON response. Service may be waking up or unavailable.`);
    }

    const result = await response.json();
    const duration = Date.now() - startTime;

    if (!response.ok) {
      console.error(`[AI Create Item] Error after ${duration}ms:`, result);
      return NextResponse.json(
        {
          success: false,
          error: result.error || "AI agent returned an error",
          duration,
        },
        { status: response.status }
      );
    }

    console.log(`[AI Create Item] Success in ${duration}ms`);
    return NextResponse.json(result);
  } catch (error: any) {
    const duration = Date.now() - startTime;
    console.error(`[AI Create Item] Error after ${duration}ms:`, error);

    // Handle timeout specifically
    if (error.name === "AbortError" || error.name === "TimeoutError") {
      return NextResponse.json(
        {
          success: false,
          error: "Request timeout. The AI agent service may be waking up (this can take 30-60 seconds on first request). Please try again.",
          errorCode: "TIMEOUT",
          duration,
        },
        { status: 504 },
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: error.message || "Failed to contact AI agent service",
        errorCode: "PROCESSING_ERROR",
        duration,
      },
      { status: 500 },
    );
  }
}
