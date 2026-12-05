import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const nextConfig = (phase: string): NextConfig => ({
  // A build cleans .next; it must never delete assets used by a running dev server.
  distDir: phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next",
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  redirects: async () => [
    { source: "/getting-started", destination: "/overview", permanent: true },
  ],
  serverExternalPackages: ["@prisma/client", "bcryptjs", "rss-parser", "cheerio", "nodemailer", "tesseract.js"],
  webpack: (config, { dev }) => {
    if (dev) {
      config.watchOptions = {
        ...config.watchOptions,
        ignored: [
          "**/node_modules/**",
          "**/.git/**",
          "**/.next/**",
          "**/.next-dev/**",
          "**/data/**",
          "**/.playwright-mcp/**",
          "**/agent-tools/**",
          "**/*.db",
          "**/*.db-journal",
        ],
      };
    }
    return config;
  },
});

export default nextConfig;
