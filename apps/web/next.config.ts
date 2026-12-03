import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The dev overlay badge sits over the sidebar footer in every screenshot
  // and screen recording; it has no place in a demo of the product.
  devIndicators: false,
};

export default nextConfig;
