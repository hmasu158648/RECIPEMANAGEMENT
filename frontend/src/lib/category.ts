// カテゴリの表示用の部品。カテゴリの名前は、DB の初期データ(docs/design/database.md)と同じ。

import type { Sort } from "@/lib/types";

const CATEGORY_ICONS: Record<string, string> = {
  主菜: "🍖",
  副菜: "🥗",
  汁物: "🍲",
  主食: "🍚",
  デザート: "🍰",
  その他: "🥣",
};

/** 「🍖 主菜」の形。見つからない名前は、文字だけ */
export function withIcon(name: string): string {
  const icon = CATEGORY_ICONS[name];
  return icon ? `${icon} ${name}` : name;
}

export function categoryIcon(name: string): string {
  return CATEGORY_ICONS[name] ?? "";
}

export const SORT_OPTIONS: { value: Sort; label: string }[] = [
  { value: "newest", label: "新しい順" },
  { value: "oldest", label: "古い順" },
  { value: "name", label: "名前順" },
  { value: "cook_minutes", label: "調理時間が短い順" },
];
