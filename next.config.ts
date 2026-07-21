import type { NextConfig } from "next";

// Allow common local-network hostnames to access Next.js dev resources
// (HMR websocket, etc.) when the app is opened from another device on the
// same LAN during development (e.g. testing on a phone/tablet).
const nextConfig: NextConfig = {
  allowedDevOrigins: [
    "localhost",
    "127.0.0.1",
    "192.168.0.199",
    ...(process.env.NEXT_ALLOWED_DEV_ORIGINS
      ? process.env.NEXT_ALLOWED_DEV_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean)
      : []),
  ],
};

export default nextConfig;
