import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pino uses dynamic requires for its transport workers that the bundler
  // (Turbopack/Webpack) cannot statically resolve. Keep it external so it's
  // loaded by Node at runtime instead of being bundled.
  serverExternalPackages: ["pino", "pino-pretty", "thread-stream"],
};

export default nextConfig;
