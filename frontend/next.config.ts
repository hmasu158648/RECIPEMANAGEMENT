import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

// 開発とビルドで共通の設定。
// cacheComponents と partialPrefetching は、静的エクスポートが未対応のため指定しない。
const commonConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default function nextConfig(phase: string): NextConfig {
  if (phase === PHASE_DEVELOPMENT_SERVER) {
    // 開発サーバーだけ: /api を FastAPI に中継する(output: "export" は指定しない)。
    // 自動テスト(e2e/)では、テスト用の API と別の作業フォルダを、環境変数で指定する。
    return {
      ...commonConfig,
      distDir: process.env.NEXT_DIST_DIR ?? ".next",
      async rewrites() {
        return [
          {
            source: "/api/:path*",
            destination: `${process.env.API_ORIGIN ?? "http://127.0.0.1:8100"}/api/:path*`,
          },
        ];
      },
    };
  }

  // それ以外(ビルド): 静的ファイルを out/ に出力する。本番の中継は nginx が行う
  return { ...commonConfig, output: "export" };
}
