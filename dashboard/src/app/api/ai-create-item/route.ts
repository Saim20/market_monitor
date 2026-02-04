import { NextRequest, NextResponse } from 'next/server';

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

    // Call Python AI agent API
    const response = await fetch(`${AI_AGENT_URL}/process`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ url, raw_name, test_mode }),
    });

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(data, { status: response.status });
    }

    return NextResponse.json(data);
  } catch (error: any) {
    console.error('AI agent API error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || 'Failed to process URL',
      },
      { status: 500 }
    );
  }
}
