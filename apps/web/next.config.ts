import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@agentrecap/shared"],
  async headers() {
    return [
      {
        source: "/r/u_:slug",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, nofollow",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
