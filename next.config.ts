import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["lbug", "better-sqlite3", "@resvg/resvg-js", "playwright-core"],
};

export default nextConfig;
