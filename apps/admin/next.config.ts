import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import { sentryBuildOptions } from "./src/lib/sentry/options";

const nextConfig: NextConfig = {
  transpilePackages: ["@intell/shared"],
};

// R6: no authToken, no source-map upload, no tunnel, telemetry off.
export default withSentryConfig(nextConfig, { ...sentryBuildOptions });
