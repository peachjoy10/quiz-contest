import type { NextConfig } from "next";

// 로그인한 사람마다 다른 화면이므로 Cache Components를 쓰지 않고 요청마다 서버에서 그린다.
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  serverExternalPackages: ["pg"],
};

export default nextConfig;
