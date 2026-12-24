import type { NextConfig } from "next";

const isAndroidBuild = process.env.BUILD_TARGET === "android";

const nextConfig: NextConfig = {
  ...(isAndroidBuild
    ? { output: "export" as const, trailingSlash: true, images: { unoptimized: true } }
    : { output: "standalone" as const }),
  allowedDevOrigins: ["**.run.app", "localhost", "127.0.0.1"],
};

export default nextConfig;
