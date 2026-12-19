// 登録・編集のフォームの状態と、入力の確認(docs/requirements/screens.md の5章、functional.md の F-01)。
// 画面を使わない処理だけを、ここに集める。

import { formatQuantity } from "@/lib/format";
import type { FieldError, Ingredient, Recipe, RecipeInput } from "@/lib/types";

export const MAX_ROWS = 50;

export const UNITS = [
  "g", "kg", "ml", "L", "小さじ", "大さじ", "カップ", "杯", "個", "本", "枚", "かけ",
  "ブロック", "箱", "袋", "パック", "缶", "丁", "束", "少々", "適量",
];
/** 数量を入れない単位 */
export const UNITS_WITHOUT_QUANTITY = ["少々", "適量"];

export type TopField = "name" | "category" | "description" | "cookMinutes" | "servings";
export type IngredientField = "name" | "quantity" | "unit" | "grams";

/** 入力欄は、すべて文字のまま持つ(保存するときに、数へ直す) */
export type IngredientRow = {
  key: number; // 行を入れ替えても、入力とエラーが一緒に動くようにするための識別
  name: string;
  quantity: string;
  unit: string;
  grams: string;
  errors: Partial<Record<IngredientField, string>>;
};

export type StepRow = { key: number; body: string; error?: string };

export type FormState = {
  name: string;
  categoryId: string; // 未選択は ""
  description: string;
  cookMinutes: string;
  servings: string;
  ingredients: IngredientRow[];
  steps: StepRow[];
  errors: Partial<Record<TopField, string>>;
};

let nextKey = 1;

export const newIngredientRow = (): IngredientRow => ({
  key: nextKey++,
  name: "",
  quantity: "",
  unit: "",
  grams: "",
  errors: {},
});

export const newStepRow = (): StepRow => ({ key: nextKey++, body: "" });

export function emptyForm(): FormState {
  return {
    name: "",
    categoryId: "",
    description: "",
    cookMinutes: "",
    servings: "",
    ingredients: [newIngredientRow()],
    steps: [newStepRow()],
    errors: {},
  };
}

/** 登録済みのレシピから、編集用の入力内容を作る */
export function recipeToForm(recipe: Recipe): FormState {
  const rows = (items: Ingredient[]): IngredientRow[] =>
    items.map((item) => ({
      key: nextKey++,
      name: item.name,
      quantity: item.quantity === null ? "" : formatQuantity(item.quantity),
      unit: item.unit ?? "",
      grams: item.grams === null ? "" : String(item.grams),
      errors: {},
    }));
  return {
    name: recipe.name,
    categoryId: String(recipe.category.id),
    description: recipe.description ?? "",
    cookMinutes: recipe.cook_minutes === null ? "" : String(recipe.cook_minutes),
    servings: recipe.servings === null ? "" : String(recipe.servings),
    ingredients: rows(recipe.ingredients),
    steps: recipe.steps.map((step) => ({ key: nextKey++, body: step.body })),
    errors: {},
  };
}

// ---------- 数の読み取り ----------

/** 「1/2」「1 1/2」を数にする。この形でなければ undefined、分母が0なら NaN */
export function parseFraction(value: string): number | undefined {
  const match = value.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/);
  if (!match) return undefined;
  const [, whole = "0", numerator, denominator] = match;
  if (Number(denominator) === 0) return NaN;
  return Number(whole) + Number(numerator) / Number(denominator);
}

type NumberRule = { min: number; max: number; decimals?: number; fractions?: boolean };

/**
 * 空なら null。範囲や小数の桁が合わなければ undefined。
 * fractions が true なら分数も受け付け、小数第2位に丸める。
 * 全角の数字や空白、「⁄」なども、半角にそろえてから調べる。
 */
export function parseNumber(text: string, rule: NumberRule): number | null | undefined {
  const value = text.normalize("NFKC").replace(/⁄/g, "/").trim();
  if (value === "") return null;
  if (rule.fractions) {
    const fraction = parseFraction(value);
    if (fraction !== undefined) {
      const rounded = Math.round(fraction * 100) / 100;
      return Number.isFinite(rounded) && rounded >= rule.min && rounded <= rule.max ? rounded : undefined;
    }
  }
  const pattern = rule.decimals ? new RegExp(`^\\d+(\\.\\d{1,${rule.decimals}})?$`) : /^\d+$/;
  const number = Number(value);
  return pattern.test(value) && number >= rule.min && number <= rule.max ? number : undefined;
}

// ---------- 入力の確認 ----------

const length = (text: string) => Array.from(text).length;

export type Validated = {
  /** エラーの表示を反映した入力内容 */
  form: FormState;
  /** 誤りがなければ、API へ送る内容 */
  input: RecipeInput | null;
};

export function validateForm(form: FormState): Validated {
  let valid = true;
  const errors: FormState["errors"] = {};
  const fail = (field: TopField, message: string) => {
    errors[field] = message;
    valid = false;
  };

  const text = (value: string, max: number, label: string, required: boolean) => {
    const trimmed = value.trim();
    if (required && !trimmed) return { value: null, error: `${label}を入力してください` };
    if (length(trimmed) > max) return { value: null, error: `${label}は${max}文字までです` };
    return { value: trimmed || null, error: undefined };
  };

  const name = text(form.name, 100, "レシピ名", true);
  if (name.error) fail("name", name.error);
  const description = text(form.description, 1000, "説明", false);
  if (description.error) fail("description", description.error);

  const cookMinutes = parseNumber(form.cookMinutes, { min: 1, max: 1440 });
  if (cookMinutes === undefined) fail("cookMinutes", "調理時間は1〜1440の整数で入力してください");
  const servings = parseNumber(form.servings, { min: 1, max: 100 });
  if (servings === undefined) fail("servings", "人数は1〜100の整数で入力してください");
  if (form.categoryId === "") fail("category", "カテゴリを選んでください");

  const ingredients: Ingredient[] = [];
  const ingredientRows = form.ingredients.map((row) => {
    const rowErrors: IngredientRow["errors"] = {};
    const itemName = text(row.name, 100, "材料名", true);
    if (itemName.error) rowErrors.name = itemName.error;

    const quantity = parseNumber(row.quantity, { min: 0.01, max: 99999.99, decimals: 2, fractions: true });
    if (quantity === undefined) {
      rowErrors.quantity =
        "数量は、0.5・1/2・1 1/2 のように入力してください(0より大きく99999.99まで。小数は2桁まで)";
    }
    const grams = parseNumber(row.grams, { min: 0.1, max: 999999.9, decimals: 1 });
    if (grams === undefined) rowErrors.grams = "目安は0より大きく999999.9まで(小数は1桁まで)です";

    // 数量と単位の組み合わせ
    const hasQuantity = row.quantity.trim() !== "";
    if (UNITS_WITHOUT_QUANTITY.includes(row.unit)) {
      if (hasQuantity) rowErrors.quantity = "数量は空にしてください";
    } else if (hasQuantity && !row.unit) {
      rowErrors.unit = "単位を選んでください";
    } else if (!hasQuantity && row.unit) {
      rowErrors.quantity = "数量を入力してください";
    }

    if (Object.keys(rowErrors).length > 0) valid = false;
    ingredients.push({
      name: itemName.value ?? "",
      quantity: quantity ?? null,
      unit: row.unit || null,
      grams: grams ?? null,
    });
    return { ...row, errors: rowErrors };
  });

  const steps: { body: string }[] = [];
  const stepRows = form.steps.map((row) => {
    const step = text(row.body, 500, "手順", true);
    if (step.error) valid = false;
    steps.push({ body: step.value ?? "" });
    return { ...row, error: step.error };
  });

  const next: FormState = { ...form, errors, ingredients: ingredientRows, steps: stepRows };
  if (!valid) return { form: next, input: null };
  return {
    form: next,
    input: {
      name: name.value ?? "",
      category_id: Number(form.categoryId),
      description: description.value,
      cook_minutes: cookMinutes ?? null,
      servings: servings ?? null,
      ingredients,
      steps,
    },
  };
}

/**
 * API の 422(欄ごとの理由)を、入力内容へ反映する。
 * 反映先が見つからない理由があれば、false を返す(呼び出し側で、全体のお知らせを出す)。
 */
export function applyApiErrors(form: FormState, fieldErrors: FieldError[]): { form: FormState; allShown: boolean } {
  const next: FormState = {
    ...form,
    errors: { ...form.errors },
    ingredients: form.ingredients.map((row) => ({ ...row, errors: { ...row.errors } })),
    steps: form.steps.map((row) => ({ ...row })),
  };
  let allShown = fieldErrors.length > 0;
  const top: Record<string, TopField> = {
    name: "name",
    category_id: "category",
    description: "description",
    cook_minutes: "cookMinutes",
    servings: "servings",
  };
  for (const { field, message } of fieldErrors) {
    const parts = field.split(".");
    if (parts.length === 1 && top[parts[0]]) {
      next.errors[top[parts[0]]] = message;
    } else if (parts[0] === "ingredients" && parts.length === 3 && next.ingredients[Number(parts[1])]) {
      next.ingredients[Number(parts[1])].errors[parts[2] as IngredientField] = message;
    } else if (parts[0] === "steps" && next.steps[Number(parts[1])]) {
      next.steps[Number(parts[1])].error = message;
    } else {
      allShown = false;
    }
  }
  return { form: next, allShown };
}

/** 複製の名前。末尾に「(コピー)」を付ける。100文字を超えるときは、元の名前を後ろから削る */
export function copyName(name: string): string {
  const suffix = "(コピー)";
  const room = 100 - Array.from(suffix).length;
  return Array.from(name).slice(0, room).join("") + suffix;
}

/** 入力内容が変わったかを比べるための、エラー表示と識別を除いた形 */
export function snapshot(form: FormState): string {
  return JSON.stringify([
    form.name,
    form.categoryId,
    form.description,
    form.cookMinutes,
    form.servings,
    form.ingredients.map((r) => [r.name, r.quantity, r.unit, r.grams]),
    form.steps.map((r) => r.body),
  ]);
}
