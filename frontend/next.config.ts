import type { NextConfig } from "next";

const config: NextConfig = {
  async rewrites() {
    return [{ source: "/telemetry", destination: "http://127.0.0.1:8000/telemetry" }];
  },
};
export default config;
