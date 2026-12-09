import path from "node:path";
import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function createNextConfig(phase: string): NextConfig {
  return {
    ...(process.env.DOCKER_BUILD === "1" ? { output: "standalone" as const } : {}),
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next",
    transpilePackages: ["@kart/shared"],
    outputFileTracingRoot: path.join(import.meta.dirname, "../../"),
  };
}
