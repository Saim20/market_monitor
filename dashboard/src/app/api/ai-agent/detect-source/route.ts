import { NextRequest, NextResponse } from "next/server";

/**
 * Source detection API - proxies to external AI agent service.
 * Determines which scraper to use based on URL.
 *
 * POST /api/ai-agent/detect-source
 * Body: { url: string }
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { url } = body;

    if (!url) {
      return NextResponse.json(
        { success: false, error: "URL is required" },
        { status: 400 },
      );
    }

    // External AI agent service
    const aiAgentUrl = process.env.AI_AGENT_URL || "http://localhost:3000";
    
    const response = await fetch(`${aiAgentUrl}/detect-source`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ url }),
    });

    const result = await response.json();
    
    if (!response.ok) {
      return NextResponse.json(
        { success: false, error: result.error || "Detection failed" },
        { status: response.status }
      );
    }

    return NextResponse.json({ success: true, source: result.source });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 },
    );
  }
}

