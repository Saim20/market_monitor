#!/usr/bin/env node

/**
 * CLI entry point for Market Monitor scraper.
 * Ported from Python run_scraper.py.
 *
 * Usage:
 *   node dist/cli.js --all            # Run all spiders
 *   node dist/cli.js --spider chaldal  # Run specific spider
 *   node dist/cli.js --test-mode       # Dry run (no DB writes)
 *   node dist/cli.js --list            # List available spiders
 */

import { Command } from "commander";
import { writeFileSync, existsSync, readFileSync } from "fs";
import { chromium } from "playwright-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";
import { ChaldalScraper } from "./sites/ChaldalScraper.js";
import { ShwapnoScraper } from "./sites/ShwapnoScraper.js";
import type { BaseScraper } from "./base/BaseScraper.js";
import type { ScrapeRunReport } from "@market-monitor/shared";

// Register stealth plugin for anti-bot bypass
chromium.use(StealthPlugin());

// Spider registry
const SPIDER_REGISTRY: Record<string, (testMode: boolean) => BaseScraper> = {
  chaldal: (testMode) => new ChaldalScraper(testMode),
  shwapno: (testMode) => new ShwapnoScraper(testMode),
};

/**
 * Load .env file if it exists (for local development)
 */
function loadEnvFile(): void {
  // When running from dist/cli.js, need to go up 3 levels to reach root .env
  const envPath = new URL("../../../.env", import.meta.url).pathname;
  if (existsSync(envPath)) {
    const content = readFileSync(envPath, "utf-8");
    for (const line of content.split("\n")) {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith("#") && trimmed.includes("=")) {
        const [key, ...valueParts] = trimmed.split("=");
        const value = valueParts.join("=");
        if (!process.env[key.trim()]) {
          process.env[key.trim()] = value.trim();
        }
      }
    }
  }
}

async function runSpiders(
  spiderNames: string[],
  testMode: boolean,
): Promise<ScrapeRunReport[]> {
  console.log(`Running spiders: ${spiderNames.join(", ")}`);
  if (testMode) console.log("🧪 TEST MODE: Database writes disabled");

  const reports: ScrapeRunReport[] = [];

  // Launch browser once, reuse across spiders
  const browser = await chromium.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
    ],
  });

  try {
    for (const name of spiderNames) {
      const factory = SPIDER_REGISTRY[name];
      if (!factory) {
        console.warn(`Unknown spider: ${name}, skipping`);
        continue;
      }

      const spider = factory(testMode);
      const report = await spider.run(browser);
      reports.push(report);
    }
  } finally {
    await browser.close();
  }

  return reports;
}

// CLI
const program = new Command();

program
  .name("scrape")
  .description("Market Monitor web scraper")
  .option("-s, --spider <name>", "Spider to run (can be specified multiple times)", (val, arr: string[]) => {
    arr.push(val);
    return arr;
  }, [] as string[])
  .option("-a, --all", "Run all spiders")
  .option("-t, --test-mode", "Run without writing to database")
  .option("-l, --list", "List available spiders")
  .option("-o, --output <path>", "Write JSON report to file")
  .action(async (opts) => {
    // List spiders
    if (opts.list) {
      console.log("Available spiders:");
      for (const name of Object.keys(SPIDER_REGISTRY)) {
        console.log(`  - ${name}`);
      }
      process.exit(0);
    }

    // Load env
    loadEnvFile();

    // Validate environment
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) {
      console.error("Missing SUPABASE_URL or SUPABASE_SECRET_KEY environment variables.");
      process.exit(1);
    }

    // Determine spiders
    let spiderNames: string[];
    if (opts.all || opts.spider.length === 0) {
      spiderNames = Object.keys(SPIDER_REGISTRY);
    } else {
      spiderNames = opts.spider;
    }

    const startTime = new Date();
    console.log(`Starting scrape at ${startTime.toISOString()}`);

    try {
      const reports = await runSpiders(spiderNames, !!opts.testMode);

      const endTime = new Date();
      const durationSec = (endTime.getTime() - startTime.getTime()) / 1000;
      console.log(`\nScrape completed in ${durationSec.toFixed(1)} seconds`);

      // Summary
      let totalSuccess = 0;
      let totalErrors = 0;
      for (const report of reports) {
        totalSuccess += report.successCount;
        totalErrors += report.errorCount;
      }
      console.log(`Total: ${totalSuccess} success, ${totalErrors} errors`);

      // Write report artifact
      const outputPath =
        opts.output ??
        `scrape-results-${startTime.toISOString().replace(/[:.]/g, "-")}.json`;
      writeFileSync(outputPath, JSON.stringify(reports, null, 2));
      console.log(`Report written to: ${outputPath}`);

      // Exit with error code if there were failures
      if (totalErrors > 0 && totalSuccess === 0) {
        process.exit(1);
      }
    } catch (err) {
      console.error("Fatal scraper error:", err);
      process.exit(1);
    }
  });

program.parse();
