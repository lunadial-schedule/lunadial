import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      bodySizeLimit: '10mb',
    },
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.pstatic.net",
      },
      {
        protocol: "https",
        hostname: "livecloud-thumb.akamaized.net",
      },
      {
        protocol: "https",
        hostname: "**.sooplive.com",
      },
      {
        protocol: "https",
        hostname: "**.sooplive.co.kr",
      },
      {
        protocol: "https",
        hostname: "**.afreecatv.com",
      },
      {
        protocol: "https",
        hostname: "**.ci.me",
      },
    ],
  },
};

export default nextConfig;
