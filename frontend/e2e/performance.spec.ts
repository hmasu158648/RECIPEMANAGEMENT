// 速さの目安(docs/requirements/non-functional.md の1章)。レシピ100件で確かめる。
// テストは開発用の画面(next dev)で動く。本番用のビルドは、これより軽い。

import { expect, test } from "@playwright/test";
import { CATEGORY, createRecipes, resetRecipes } from "./helpers";

test("レシピ100件で、一覧・検索・入力候補・書き出しが、目安の時間に収まる", async ({ page, request }) => {
  test.setTimeout(120_000);
  await resetRecipes(request);
  const categories = Object.values(CATEGORY);
  await createRecipes(
    request,
    Array.from({ length: 100 }, (_, i) => ({
      name: `焼き料理${i}`,
      category: categories[i % categories.length],
      ingredients: Array.from({ length: 8 }, (_, k) => `材料${(i * 8 + k) % 300}`),
    })),
  );

  const count = page.locator("p[aria-live=polite]");
  const input = page.getByRole("combobox", { name: "レシピ名・材料名で検索" });
  const measured: Record<string, number> = {};
  const time = async (name: string, action: () => Promise<unknown>) => {
    const start = Date.now();
    await action();
    measured[name] = Date.now() - start;
  };

  await page.goto("/"); // 1回目は、開発用の画面の準備(コンパイル)を含むので、数えない
  await expect(count).toHaveText("全部で 100件");

  await time("一覧", async () => {
    await page.goto("/");
    await expect(count).toHaveText("全部で 100件");
  });
  await time("検索", async () => {
    await input.fill("材料1");
    await page.getByRole("button", { name: "検索", exact: true }).click();
    await expect(count).toHaveText(/「材料1」で \d+件/);
  });
  await time("書き出し", async () => {
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "書き出し", exact: true }).click();
    await download;
  });

  // 入力候補: 漢字の読みが使える状態で、1文字を入れてから、候補が画面に出るまで
  await input.fill("やき");
  await expect(page.getByRole("option").first()).toBeVisible({ timeout: 60_000 });
  await input.fill("");
  await expect(page.getByRole("option")).toHaveCount(0);
  measured["入力候補"] = await input.evaluate(
    (element: HTMLInputElement) =>
      new Promise<number>((resolve) => {
        const start = performance.now();
        const observer = new MutationObserver(() => {
          if (document.querySelectorAll("[role=option]").length === 0) return;
          observer.disconnect();
          requestAnimationFrame(() => resolve(performance.now() - start));
        });
        observer.observe(document.body, { childList: true, subtree: true });
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(element, "や");
        element.dispatchEvent(new Event("input", { bubbles: true }));
      }),
  );

  console.log("計測(ミリ秒):", JSON.stringify(measured));
  expect(measured["一覧"]).toBeLessThan(2000);
  expect(measured["検索"]).toBeLessThan(2000);
  expect(measured["書き出し"]).toBeLessThan(1000);
  expect(measured["入力候補"]).toBeLessThan(100);
});
