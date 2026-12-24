// README 用に、操作の様子を録画して、動く画像(GIF)にする。`npm run demo` のときだけ動く(@demo)。
// 普通の `npm run e2e` では動かさない(画像が、勝手に上書きされないようにするため)。
//
// - レシピは、見本(backend/samples/recipes.json)を使う。テスト用の DB(recipe_test)に入れる。開発用のデータには触れない。
// - 画面の中身だけを撮るので、アドレスバーは写らない。
// - 途中で失敗したら、前の画像は、そのまま残る(最後まで操作できたときだけ保存する)。

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import sharp from "sharp"; // Next.js と一緒に入る画像の部品
import { resetRecipes } from "./helpers";

const OUT = path.resolve(__dirname, "../../docs/images/demo.gif");
const SAMPLES = path.resolve(__dirname, "../../backend/samples/recipes.json");
const SIZE = { width: 960, height: 800 };
const FRAME_MS = 100; // 1秒に10枚
const LAST_FRAME_MS = 2000; // くり返す前に、最後の画面で止める時間
const MAX_BYTES = 10 * 1024 * 1024; // GitHub で画像として扱いやすい大きさ

type Frame = { data: Buffer; timestamp: number };

// 失敗したときの記録(trace)も画面を撮るので、同時に動かすと、録画が小さくなる
test.use({ viewport: SIZE, trace: "off" });

async function seed(request: APIRequestContext) {
  await resetRecipes(request);
  const categories: { id: number; name: string }[] = await (await request.get("/api/categories")).json();
  for (const { category, is_favorite, ...recipe } of JSON.parse(readFileSync(SAMPLES, "utf8"))) {
    const category_id = categories.find((c) => c.name === category)?.id;
    const created = await request.post("/api/recipes", { data: { ...recipe, category_id } });
    if (!created.ok()) throw new Error(`登録できませんでした: ${recipe.name} (${created.status()})`);
    if (is_favorite) {
      const { id } = await created.json();
      await request.patch(`/api/recipes/${id}/favorite`, { data: { is_favorite } });
    }
  }
}

/** 画面が変わったときだけ届くコマを、一定の間隔にそろえる。同じコマが続く間は、1枚を長く見せる */
function toSlides(frames: Frame[], end: number) {
  const slides: { data: Buffer; delay: number }[] = [];
  let index = 0;
  for (let time = frames[0].timestamp; time < end; time += FRAME_MS) {
    while (index + 1 < frames.length && frames[index + 1].timestamp <= time) index += 1;
    const last = slides.at(-1);
    if (last?.data.equals(frames[index].data)) last.delay += FRAME_MS;
    else slides.push({ data: frames[index].data, delay: FRAME_MS });
  }
  slides[slides.length - 1].delay += LAST_FRAME_MS;
  return slides;
}

test("@demo 操作の様子を録画する", async ({ page, request }) => {
  test.setTimeout(180_000);
  await seed(request);

  // 開発用のサーバーは、初めて開く画面に時間がかかるので、録画の前に一度ずつ開いておく
  const search = page.getByRole("combobox", { name: "レシピ名・材料名で検索" });
  await page.goto("/recipes/new");
  await expect(page.getByLabel("レシピ名(必須)")).toBeVisible();
  await page.goto("/");
  await page.getByRole("link", { name: /焼きりんご/ }).click();
  await expect(page.getByRole("heading", { name: "焼きりんご" })).toBeVisible();
  await page.goto("/");
  await search.fill("やき");
  await expect(page.getByRole("option", { name: "焼きりんご" })).toBeVisible({ timeout: 60_000 });
  await page.goto("/");
  await expect(page.getByRole("link", { name: /焼きりんご/ })).toBeVisible();
  // 開発用の画面に出る、黒い「N」のマークを消す(画面の移動では消えないように、録画中は再読み込みをしない)
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });

  const pause = (ms: number) => page.waitForTimeout(ms);
  const type = (target: Locator, text: string) => target.pressSequentially(text, { delay: 90 });
  const frames: Frame[] = [];
  await page.screencast.showActions({ cursor: "pointer", duration: 400, style: { title: "display: none" } });
  await page.screencast.start({
    size: SIZE,
    quality: 95,
    onFrame: ({ data, timestamp }) => {
      frames.push({ data, timestamp });
    },
  });

  // 検索: ひらがなで、漢字の名前を探す
  await caption(page, "ひらがなで、漢字の名前も探せます");
  await pause(1000);
  await search.click();
  await type(search, "やき");
  await expect(page.getByRole("option", { name: "焼きりんご" })).toBeVisible();
  await pause(900);
  await page.getByRole("option", { name: "焼きりんご" }).click();
  await expect(page.locator("p[aria-live=polite]")).toHaveText("「焼きりんご」で 1件");
  await pause(700);

  // 詳細
  await page.getByRole("link", { name: /焼きりんご/ }).click();
  await expect(page.getByRole("heading", { name: "焼きりんご" })).toBeVisible();
  await caption(page, "材料と手順を見ながら、作れます");
  await pause(2000);
  await page.getByRole("link", { name: "一覧へ戻る" }).click();
  await page.getByRole("button", { name: "検索の言葉を消す" }).click();
  await pause(500);

  // 登録
  await page.getByRole("link", { name: "新規登録" }).click();
  await expect(page.getByLabel("レシピ名(必須)")).toBeVisible();
  await caption(page, "新しいレシピを登録します");
  await type(page.getByLabel("レシピ名(必須)"), "オムライス");
  await page.getByRole("combobox", { name: "カテゴリ(必須)" }).click();
  await page.getByRole("option", { name: /主食/ }).click();
  await page.getByRole("combobox", { name: "調理時間" }).click();
  await page.getByRole("option", { name: "25分", exact: true }).click();
  await type(page.getByLabel("材料1の名前"), "卵");
  await type(page.getByLabel("材料1の数量"), "4");
  await page.getByRole("combobox", { name: "材料1の単位" }).click();
  await page.getByRole("option", { name: "個", exact: true }).click();
  await type(page.getByLabel("手順1", { exact: true }), "ごはんを炒めて、卵で包む");
  await pause(300);
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("heading", { name: "オムライス" })).toBeVisible();
  await pause(1200);

  // お気に入り
  await caption(page, "お気に入りの印を付けます");
  await page.getByRole("button", { name: /^オムライス: / }).click();
  await page.mouse.move(SIZE.width / 2, SIZE.height / 2); // 矢印で、しおりを隠さない
  await pause(1300);

  // 削除
  await caption(page, "確認してから、削除します");
  await page.getByRole("button", { name: "削除", exact: true }).click();
  await pause(900);
  await page.getByRole("button", { name: "はい" }).click();
  await expect(page.getByText("削除しました")).toBeVisible();
  await pause(1500);

  await page.screencast.stop();

  const slides = toSlides(frames, frames[frames.length - 1].timestamp + FRAME_MS);
  const gif = await sharp(
    slides.map((slide) => slide.data),
    { join: { animated: true } },
  )
    .gif({ delay: slides.map((slide) => slide.delay), loop: 0, colours: 128, dither: 0, effort: 7, interFrameMaxError: 4 })
    .toBuffer();

  const seconds = slides.reduce((total, slide) => total + slide.delay, 0) / 1000;
  console.log(`${seconds.toFixed(1)}秒、${slides.length}枚、${(gif.length / 1024 / 1024).toFixed(1)}MB`);
  expect(gif.length).toBeLessThan(MAX_BYTES);
  writeFileSync(OUT, gif);
});

let hideCaption: { dispose(): Promise<void> } | undefined;

/** 画面の下に、いま何をしているかを、短い文で出す(録画だけに写る) */
async function caption(page: Page, text: string) {
  await hideCaption?.dispose();
  hideCaption = await page.screencast.showOverlay(
    `<div style="position:absolute;bottom:20px;left:50%;transform:translateX(-50%);padding:10px 22px;border-radius:8px;background:rgba(40,30,25,.88);color:#fff;font:600 20px sans-serif;white-space:nowrap">${text}</div>`,
  );
}
