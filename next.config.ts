import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // chỉ chép file thật sự dùng lúc chạy → image Docker nhỏ hơn nhiều
  output: "standalone",
  // DB + app_secret không bao giờ được chép vào bản build
  outputFileTracingExcludes: { "*": ["./data/**"] },
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["better-sqlite3"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
