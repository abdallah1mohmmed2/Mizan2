import type { NextConfig } from "next";

const buildTarget = process.env.BUILD_TARGET;
const isStaticExport =
  buildTarget === "android" || buildTarget === "windows" || buildTarget === "static";

const nextConfig: NextConfig = {
  ...(isStaticExport
    ? { output: "export" as const, trailingSlash: true, images: { unoptimized: true } }
    : { output: "standalone" as const }),
  allowedDevOrigins: ["**.run.app", "localhost", "127.0.0.1"],
};

export default nextConfig;
