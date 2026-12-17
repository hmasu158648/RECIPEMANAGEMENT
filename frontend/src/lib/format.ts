// 詳細の画面などで使う、表示用の整形。

import type { Ingredient } from "@/lib/types";

const FRACTIONS: [number, string][] = [
  [1 / 4, "1/4"],
  [1 / 3, "1/3"],
  [1 / 2, "1/2"],
  [2 / 3, "2/3"],
  [3 / 4, "3/4"],
];

/** 数量を、分かりやすい形にする(0.5 → 1/2、1.5 → 1 1/2、3 → 3) */
export function formatQuantity(quantity: number): string {
  const whole = Math.floor(quantity);
  const rest = quantity - whole;
  if (rest < 0.005) return String(whole);
  const near = FRACTIONS.find(([value]) => Math.abs(rest - value) < 0.006);
  if (!near) return String(quantity);
  return whole > 0 ? `${whole} ${near[1]}` : near[1];
}

/** 材料1行の文字。入力していない項目は出さない(例: 「じゃがいも  3 個  (約450g)」) */
export function ingredientText(item: Ingredient): string {
  const parts = [item.name];
  if (item.quantity !== null) parts.push(`${formatQuantity(item.quantity)} ${item.unit ?? ""}`.trim());
  else if (item.unit) parts.push(item.unit);
  if (item.grams !== null) parts.push(`(約${item.grams}g)`);
  return parts.join("  ");
}

/** UTC の ISO 8601 を、日本時間の「2026/12/17 10:30」にする */
export function formatJst(iso: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("ja-JP", {
      timeZone: "Asia/Tokyo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(iso))
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}/${parts.month}/${parts.day} ${parts.hour}:${parts.minute}`;
}

/** URL の ?id= の値。"12" だけを番号とみなす(空、"abc"、"1.5"、"-3" は null) */
export function parseId(raw: string | null): number | null {
  return raw !== null && /^[1-9][0-9]*$/.test(raw) ? Number(raw) : null;
}
