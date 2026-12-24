// README 用に、操作の様子を録画して、動く画像(GIF)にする。`npm run demo` のときだけ動く(@demo)。
// 普通の `npm run e2e` では動かさない(画像が、勝手に上書きされないようにするため)。
//
// - レシピは、見本(backend/samples/recipes.json)を使う。テスト用の DB(recipe_test)に入れる。開発用のデータには触れない。
// - 画面の中身だけを撮るので、アドレスバーは写らない。
// - 場面は6つ: 探す、絞り込む、詳細、登録(行の追加・並べ替え・削除)、編集・お気に入り・複製、削除・書き出し。
//   字幕の「2/6」は、場面の番号。場面を増減したら、SCENES の数も直す。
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
const SCENES = 6;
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
  for (const link of ["編集", "複製"]) {
    await page.getByRole("link", { name: link }).click();
    await expect(page.getByLabel("レシピ名(必須)")).toHaveValue(/焼きりんご/);
    await page.getByRole("link", { name: "キャンセル" }).click();
    await expect(page.getByRole("heading", { name: "焼きりんご" })).toBeVisible();
  }
  await page.goto("/");
  await search.fill("やき");
  await expect(page.getByRole("option", { name: "焼きりんご" })).toBeVisible({ timeout: 60_000 });
  await page.goto("/");
  await expect(page.getByRole("link", { name: /焼きりんご/ })).toBeVisible();
  // 開発用の画面に出る、黒い「N」のマークを消す(画面の移動では消えないように、録画中は再読み込みをしない)
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });

  const pause = (ms: number) => page.waitForTimeout(ms);
  const type = (target: Locator, text: string) => target.pressSequentially(text, { delay: 70 });
  const pick = async (box: string, option: string | RegExp) => {
    await page.getByRole("combobox", { name: box }).click();
    await page.getByRole("option", { name: option, exact: typeof option === "string" }).click();
  };
  const button = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
  const count = page.locator("p[aria-live=polite]");
  const restMouse = () => page.mouse.move(SIZE.width / 2, SIZE.height - 90); // 矢印で、見せたいものを隠さない
  /** 見せたい場所を、画面の中ほどに出す(字幕と重ならないように) */
  const center = async (target: Locator) => {
    await target.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "smooth" }));
    await pause(500);
  };
  const frames: Frame[] = [];
  await page.screencast.showActions({ cursor: "pointer", duration: 350, style: { title: "display: none" } });
  await page.screencast.start({
    size: SIZE,
    quality: 95,
    onFrame: ({ data, timestamp }) => {
      frames.push({ data, timestamp });
    },
  });

  // 1. 探す
  await caption(page, 1, "ひらがなの「やき」で、漢字の「焼きりんご」が見つかります");
  await pause(1200);
  await search.click();
  await type(search, "やき");
  await expect(page.getByRole("option", { name: "焼きりんご" })).toBeVisible();
  await pause(2000);
  await page.getByRole("option", { name: "焼きりんご" }).click();
  await expect(count).toHaveText("「焼きりんご」で 1件");
  await pause(1000);
  await button("検索の言葉を消す").click();
  await caption(page, 1, "カタカナで入力しても、ひらがなの材料が見つかります");
  await type(search, "ニンジン");
  await pause(1000);
  await search.press("Enter");
  await expect(count).toHaveText("「ニンジン」で 3件");
  await pause(1500);
  await caption(page, 1, "材料を2つ入れると、両方を使うレシピだけになります");
  await type(search, " 玉ねぎ");
  await search.press("Enter");
  await expect(count).toHaveText("「ニンジン 玉ねぎ」で 2件");
  await pause(1500);
  await button("検索の言葉を消す").click();

  // 2. 絞り込む、並べ替える
  await caption(page, 2, "カテゴリやお気に入りで絞り込めます");
  await pick("カテゴリ", /主菜/);
  await expect(count).toHaveText(/^絞り込み: /);
  await pause(1100);
  await page.getByRole("checkbox", { name: /お気に入りのみ/ }).click();
  await expect(count).toHaveText("絞り込み: 2件");
  await pause(1300);
  await page.getByRole("checkbox", { name: /お気に入りのみ/ }).click();
  await pick("カテゴリ", "すべて");
  await caption(page, 2, "調理時間が短い順などに、並べ替えられます");
  await pick("並び", "調理時間が短い順");
  await pause(1600);

  // 3. 詳細
  await page.getByRole("link", { name: /ペペロンチーノ/ }).click();
  await expect(page.getByRole("heading", { name: "ペペロンチーノ" })).toBeVisible();
  await caption(page, 3, "料理中は、終わった材料や手順に印を付けられます");
  await pause(900);
  const checks = page.locator("article section").getByRole("button");
  await checks.nth(0).click();
  await checks.nth(1).click();
  await button(/^1\. /).click();
  await pause(1300);
  await page.getByRole("link", { name: "一覧へ戻る" }).click();

  // 4. 登録
  await page.getByRole("link", { name: "新規登録" }).click();
  await expect(page.getByLabel("レシピ名(必須)")).toBeVisible();
  await caption(page, 4, "新しいレシピを登録します");
  await type(page.getByLabel("レシピ名(必須)"), "オムライス");
  await pick("カテゴリ(必須)", /主食/);
  await pick("調理時間", "25分");
  await pick("人数", "2人分");
  await center(page.getByLabel("材料1の名前"));
  await type(page.getByLabel("材料1の名前"), "卵");
  await type(page.getByLabel("材料1の数量"), "4");
  await pick("材料1の単位", "個");
  await caption(page, 4, "[+] で、すぐ下に行を追加します");
  await button("材料1の下に行を追加").click();
  await type(page.getByLabel("材料2の名前"), "ごはん");
  await button("材料2の下に行を追加").click();
  await type(page.getByLabel("材料3の名前"), "牛乳");
  await pause(500);
  await caption(page, 4, "[↑] [↓] で、順番を入れ替えます");
  await button("材料2を1つ上へ").click();
  await expect(page.getByLabel("材料1の名前")).toHaveValue("ごはん");
  await pause(1300);
  await caption(page, 4, "[×] で、いらない行を消します");
  await button("材料3を削除").click();
  await expect(page.getByLabel("材料3の名前")).toHaveCount(0);
  await pause(1100);
  await center(page.getByLabel("手順1", { exact: true }));
  await caption(page, 4, "手順も、同じように入れ替えられます");
  await type(page.getByLabel("手順1", { exact: true }), "卵で包む");
  await button("+ 手順を追加").click();
  await type(page.getByLabel("手順2", { exact: true }), "ごはんを炒める");
  await pause(300);
  await button("手順2を1つ上へ").click();
  await expect(page.getByLabel("手順1", { exact: true })).toHaveValue("ごはんを炒める");
  await pause(1300);
  await button("保存").click();
  await expect(page.getByRole("heading", { name: "オムライス" })).toBeVisible();
  await caption(page, 4, "並べ替えたとおりに、登録できました");
  await restMouse();
  await pause(1800);

  // 5. 編集、お気に入り、複製
  await caption(page, 5, "あとから編集できます");
  await page.getByRole("link", { name: "編集" }).click();
  await expect(page.getByLabel("レシピ名(必須)")).toHaveValue("オムライス");
  await page.getByLabel("レシピ名(必須)").press("Home");
  await type(page.getByLabel("レシピ名(必須)"), "ふわふわ");
  await button("保存").click();
  await expect(page.getByRole("heading", { name: "ふわふわオムライス" })).toBeVisible();
  await pause(1100);
  await caption(page, 5, "お気に入りの印を付けられます");
  await button(/^ふわふわオムライス: /).click();
  await restMouse();
  await pause(1200);
  await caption(page, 5, "複製して、別のレシピのもとにできます");
  await page.getByRole("link", { name: "複製" }).click();
  await expect(page.getByLabel("レシピ名(必須)")).toHaveValue("ふわふわオムライス(コピー)");
  await pause(1600);
  await page.getByRole("link", { name: "キャンセル" }).click();
  await expect(page.getByRole("heading", { name: "ふわふわオムライス" })).toBeVisible();

  // 6. 削除、書き出し
  await caption(page, 6, "確認してから、削除します");
  await button("削除").click();
  await pause(1000);
  await button("はい").click();
  await expect(page.getByText("削除しました")).toBeVisible();
  await pause(1200);
  await caption(page, 6, "全レシピを、1つのファイルに書き出せます");
  const download = page.waitForEvent("download");
  await button("書き出し").click();
  await download;
  await pause(1500);

  await page.screencast.stop();

  const slides = toSlides(frames, frames[frames.length - 1].timestamp + FRAME_MS);
  const gif = await sharp(
    slides.map((slide) => slide.data),
    { join: { animated: true } },
  )
    .gif({ delay: slides.map((slide) => slide.delay), loop: 0, colours: 128, dither: 0, effort: 7, interFrameMaxError: 0 })
    .toBuffer();

  const seconds = slides.reduce((total, slide) => total + slide.delay, 0) / 1000;
  console.log(`${seconds.toFixed(1)}秒、${slides.length}枚、${(gif.length / 1024 / 1024).toFixed(1)}MB`);
  expect(gif.length).toBeLessThan(MAX_BYTES);
  writeFileSync(OUT, gif);
});

let hideCaption: { dispose(): Promise<void> } | undefined;

/** 画面の下に、いま何をしているかを、短い文で出す(録画だけに写る) */
async function caption(page: Page, scene: number, text: string) {
  await hideCaption?.dispose();
  hideCaption = await page.screencast.showOverlay(
    `<div style="position:absolute;bottom:20px;left:50%;transform:translateX(-50%);padding:10px 22px;border-radius:8px;background:rgba(40,30,25,.88);color:#fff;font:600 20px sans-serif;white-space:nowrap"><span style="margin-right:12px;color:#f3b48f">${scene}/${SCENES}</span>${text}</div>`,
  );
}
