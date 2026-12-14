import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // chỉ chép file thật sự dùng lúc chạy → image Docker nhỏ hơn nhiều
  output: "standalone",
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
