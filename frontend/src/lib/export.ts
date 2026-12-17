// 全レシピを JSON ファイルにして、ブラウザのダウンロードで保存する(F-09)。
// ファイル名は recipes-年月日.json。日付は、ブラウザ側で付ける。

import { api } from "@/lib/api";

function fileName(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `recipes-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}.json`;
}

/** 失敗したときは ApiError を投げる(呼び出し側で、画面にお知らせを出す) */
export async function exportRecipes(): Promise<void> {
  const recipes = await api.exportAll();
  const blob = new Blob([JSON.stringify(recipes, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName(new Date());
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
