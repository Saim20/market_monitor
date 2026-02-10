/**
 * Standalone Express API for AI Agent
 * Deployed on Railway/Render with Playwright support
 */

import express from "express";
import { ScraperAgent } from "./dist/index.js";

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;

// Health check endpoint
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    service: "market-monitor-ai-agent",
  });
});

// Main AI agent endpoint - scrape + analyze + create entities
app.post("/analyze", async (req, res) => {
  const startTime = Date.now();
  const { url, raw_name, test_mode } = req.body;

  if (!url) {
    return res.status(400).json({
      success: false,
      error: "URL is required",
    });
  }

  console.log(`[${new Date().toISOString()}] Processing: ${url}`);

  const agent = new ScraperAgent({
    testMode: test_mode ?? false,
    apiKey: process.env.GOOGLE_AI_API_KEY,
  });

  try {
    const result = await agent.processUrl(url, raw_name);
    const duration = Date.now() - startTime;

    console.log(`[${new Date().toISOString()}] Success in ${duration}ms`);

    res.json({
      success: true,
      data: result,
      duration_ms: duration,
    });
  } catch (error) {
    const duration = Date.now() - startTime;
    console.error(`[${new Date().toISOString()}] Error after ${duration}ms:`, error);

    res.status(500).json({
      success: false,
      error: error.message || "Failed to process URL",
      duration_ms: duration,
    });
  } finally {
    await agent.close();
  }
});

// Source detection endpoint
app.post("/detect-source", async (req, res) => {
  const { url } = req.body;

  if (!url) {
    return res.status(400).json({ error: "URL is required" });
  }

  if (url.includes("chaldal.com")) {
    return res.json({ source: "chaldal", name: "Chaldal" });
  }

  if (url.includes("shwapno.com")) {
    return res.json({ source: "shwapno", name: "Shwapno" });
  }

  res.status(400).json({ error: "Unknown source - only chaldal.com and shwapno.com supported" });
});

// Root endpoint
app.get("/", (req, res) => {
  res.json({
    service: "Market Monitor AI Agent",
    version: "1.0.0",
    endpoints: {
      health: "GET /health",
      analyze: "POST /analyze",
      detectSource: "POST /detect-source",
    },
  });
});

app.listen(PORT, () => {
  console.log(`🚀 AI Agent API listening on port ${PORT}`);
  console.log(`📍 Health: http://localhost:${PORT}/health`);
});
