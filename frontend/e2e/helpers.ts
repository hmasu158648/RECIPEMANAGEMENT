// テストの共通の準備。レシピの登録と、全削除(テスト用 DB に対してだけ行う)。

import type { APIRequestContext } from "@playwright/test";

/** カテゴリの番号(DB の初期データ。docs/design/database.md) */
export const CATEGORY = { 主菜: 1, 副菜: 2, 汁物: 3, 主食: 4, デザート: 5, その他: 6 } as const;

export type SeedRecipe = {
  name: string;
  category: number;
  ingredients: string[];
  cookMinutes?: number;
};

/** レシピを全部消す。baseURL がテスト用の画面(3101 → API 8101 → recipe_test)であることが前提 */
export async function resetRecipes(request: APIRequestContext) {
  const response = await request.get("/api/recipes");
  const recipes: { id: number }[] = await response.json();
  for (const recipe of recipes) await request.delete(`/api/recipes/${recipe.id}`);
}

export async function createRecipes(request: APIRequestContext, recipes: SeedRecipe[]) {
  for (const recipe of recipes) {
    const response = await request.post("/api/recipes", {
      data: {
        name: recipe.name,
        category_id: recipe.category,
        description: null,
        cook_minutes: recipe.cookMinutes ?? null,
        servings: null,
        ingredients: recipe.ingredients.map((name) => ({ name, quantity: null, unit: null, grams: null })),
        steps: [{ body: "作る" }],
      },
    });
    if (!response.ok()) throw new Error(`登録できませんでした: ${recipe.name} (${response.status()})`);
  }
}
