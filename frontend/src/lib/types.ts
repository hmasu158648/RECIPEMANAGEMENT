// API(docs/design/api.md)で受け渡すデータの型。

export type Category = { id: number; name: string };

export type Sort = "newest" | "oldest" | "name" | "cook_minutes";

/** 一覧の1件(GET /api/recipes) */
export type RecipeListItem = {
  id: number;
  name: string;
  category: Category;
  cook_minutes: number | null;
  is_favorite: boolean;
};

export type Ingredient = {
  name: string;
  quantity: number | null;
  unit: string | null;
  grams: number | null;
};

export type Step = { body: string };

/** 詳細(GET /api/recipes/{id})。日時は UTC の ISO 8601(秒まで・末尾 Z) */
export type Recipe = {
  id: number;
  name: string;
  category: Category;
  description: string | null;
  cook_minutes: number | null;
  servings: number | null;
  is_favorite: boolean;
  ingredients: Ingredient[];
  steps: Step[];
  created_at: string;
  updated_at: string;
};

/** 登録・編集で送る内容(POST、PUT) */
export type RecipeInput = {
  name: string;
  category_id: number | null;
  description: string | null;
  cook_minutes: number | null;
  servings: number | null;
  ingredients: Ingredient[];
  steps: Step[];
};

/** 書き出し(GET /api/recipes/export)の1件。入力候補の元データにも使う */
export type ExportRecipe = Omit<Recipe, "id" | "category" | "created_at" | "updated_at"> & {
  category: string;
};

/** 422 のときの、欄ごとの理由。field は "ingredients.0.quantity" の形 */
export type FieldError = { field: string; message: string };
