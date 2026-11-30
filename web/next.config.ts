import type { NextConfig } from "next";

// 사진은 Supabase Storage 공개 버킷에서만 불러온다 (원본 사이트에서 직접 불러오지 않음)
const supabaseHost = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname : "";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // 최적화한 이미지를 하루 동안 캐시 (사진을 같은 경로로 바꿔도 하루 안에 반영)
    minimumCacheTTL: 86400,
    remotePatterns: supabaseHost ? [{ protocol: "https", hostname: supabaseHost, pathname: "/storage/v1/object/public/**" }] : [],
  },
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
