import { defineConfig } from "@playwright/test";

// 画面の自動テスト(Playwright)。Chrome(Chromium)だけで動かす(このアプリは Chrome 専用)。
//
// テストは、手元の開発用データに触れない。次の3つを、テスト専用に、自動で起動する。
//   - API:  ポート 8101、DB は recipe_test(pytest と同じテスト用 DB)
//   - 画面: ポート 3101、/api は 8101 へ中継、作業フォルダは .next-e2e
// いつもの開発用(API 8100、画面 3100)は、動いたままで構わない。

const API_PORT = 8101;
const WEB_PORT = 3101;
const isWindows = process.platform === "win32";
const python = isWindows ? ".venv\\Scripts\\python.exe" : ".venv/bin/python";

export default defineConfig({
  testDir: "./e2e",
  // 同じ DB を使うので、1つずつ順番に動かす
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    // 失敗したときだけ記録を残す(test-results/ は Git に入れない)
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: [
    {
      command: `${python} -m uvicorn app.main:app --host 127.0.0.1 --port ${API_PORT}`,
      cwd: "../backend",
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      env: { MYSQL_DATABASE: "recipe_test" },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `node scripts/copy-dict.mjs && npx next dev -p ${WEB_PORT} -H 127.0.0.1`,
      url: `http://127.0.0.1:${WEB_PORT}/`,
      env: {
        NEXT_DIST_DIR: ".next-e2e",
        API_ORIGIN: `http://127.0.0.1:${API_PORT}`,
      },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
