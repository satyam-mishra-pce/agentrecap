import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@agentrecap/shared"],
  // The share images read their fonts from disk at request time.
  outputFileTracingIncludes: {
    "/api/og/[slug]": ["./assets/fonts/og/*.ttf"],
    "/opengraph-image": ["./assets/fonts/og/*.ttf"],
  },
  async redirects() {
    return [
      { source: "/gallery", destination: "/", permanent: false },
      { source: "/privacy", destination: "https://github.com/satyam-mishra-pce/agentrecap#readme", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/sound/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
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
