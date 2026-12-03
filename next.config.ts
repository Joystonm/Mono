import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The dev overlay badge sits over the sidebar footer in every screenshot
  // and screen recording; it has no place in a demo of the product.
  devIndicators: false,
  // The Next.js runtime on Netlify deploys the standalone server bundle —
  // that is what a serverless function runs. Locally there is no need for
  // it, and `next start` warns when it is on, so it is left to the build
  // that actually needs it.
  output: process.env.NETLIFY ? "standalone" : undefined,
};

export default nextConfig;
