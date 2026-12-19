// 検索の入力候補(F-12)を作る。画面を使わない処理(docs/requirements/screens.md の3章)。

import type { ExportRecipe } from "@/lib/types";

export type Suggestion = {
  text: string;
  /** レシピ名は ""、材料名は "材料" */
  kind: "" | "材料";
};

export const MAX_SUGGESTIONS = 8;

const length = (text: string) => Array.from(text).length;

/**
 * 候補の一致に使う文字の正規化。全角・半角、大文字・小文字、カタカナ・ひらがなの違いをなくす。
 * 検索(API)の正規化と違い、小書きの文字(ゃ・っ)は、大きい文字と区別する。
 */
export function suggestKey(text: string): string {
  return Array.from(text, (char) => char.normalize("NFKC"))
    .join("")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

/**
 * 入力した言葉の候補(最大8件)。複数の言葉を入れているときは、最後の言葉の候補。
 * - レシピ名と材料名から作る。同じ名前は、レシピ名を優先して1つにする。
 * - 先頭が一致するものを上、途中が一致するものを下に並べる。同じ順位では、短い名前を先にする。
 * - readingOf を渡すと、漢字の読みでも探す(「生姜」で、ひらがなの「しょうが」も出る)。
 */
export function suggest(
  input: string,
  recipes: ExportRecipe[],
  readingOf: (text: string) => string = () => "",
): Suggestion[] {
  const word = input.trim().split(/[\s　]+/).pop();
  if (!word) return [];

  const query = suggestKey(word);
  const queries = [query];
  const wordReading = suggestKey(readingOf(word));
  if (wordReading && wordReading !== query) queries.push(wordReading);

  const names = new Map<string, Suggestion["kind"]>();
  for (const recipe of recipes) names.set(recipe.name, "");
  for (const recipe of recipes) {
    for (const item of recipe.ingredients) if (!names.has(item.name)) names.set(item.name, "材料");
  }

  const found: (Suggestion & { rank: number })[] = [];
  for (const [text, kind] of names) {
    const keys = [suggestKey(text)];
    const reading = suggestKey(readingOf(text));
    if (reading) keys.push(reading);
    if (keys.some((key) => queries.some((q) => key.startsWith(q)))) found.push({ text, kind, rank: 0 });
    else if (keys.some((key) => queries.some((q) => key.includes(q)))) found.push({ text, kind, rank: 1 });
  }

  return found
    .sort((a, b) => a.rank - b.rank || length(a.text) - length(b.text) || a.text.localeCompare(b.text, "ja"))
    .slice(0, MAX_SUGGESTIONS)
    .map(({ text, kind }) => ({ text, kind }));
}
