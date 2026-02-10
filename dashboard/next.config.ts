import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Enable React strict mode for better development experience
  reactStrictMode: true,

  // Prevent webpack from bundling Node.js-only packages used by the AI agent
  // (Playwright, stealth plugin, etc.) — they run server-side only in API routes
  serverExternalPackages: [
    "playwright",
    "playwright-core",
    "playwright-extra",
    "puppeteer-extra-plugin-stealth",
    "puppeteer-extra-plugin",
    "clone-deep",
    "merge-deep",
  ],
};

export default nextConfig;
