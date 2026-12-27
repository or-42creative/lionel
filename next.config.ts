import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg"],
  async redirects() {
    return [{ source: "/", destination: "/lionel", permanent: false }];
  },
};

export default nextConfig;
