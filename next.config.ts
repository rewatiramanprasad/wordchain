import type { NextConfig } from "next";

const nextConfig = {
  allowedDevOrigins: ["localhost", "127.0.0.1", "192.168.0.21", "192.168.0.*", "192.168.1.*", "*.loca.lt", "*.localtunnel.me"]
} as any as NextConfig;

export default nextConfig;
