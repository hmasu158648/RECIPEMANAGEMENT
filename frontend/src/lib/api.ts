// API の呼び出しは、すべてここを通す。仕様は docs/design/api.md。
// 画面は、常に同じ場所の /api/... を呼ぶ(開発は Next.js が、本番は nginx が中継する)。

import type {
  Category,
  ExportRecipe,
  FieldError,
  Recipe,
  RecipeInput,
  RecipeListItem,
  Sort,
} from "@/lib/types";

/** 通信が10秒を超えたら、接続できなかったとみなす(画面仕様の6章) */
const TIMEOUT_MS = 10_000;

/**
 * 失敗の種類。
 * - network: 応答がない(接続できない、10秒を超えた)
 * - not_found: 404(存在しない番号)
 * - invalid: 422(入力の誤り。fieldErrors に、欄ごとの理由)
 * - server: そのほかの、サーバー側のエラー
 */
export type ApiErrorKind = "network" | "not_found" | "invalid" | "server";

export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    readonly fieldErrors: FieldError[] = [],
  ) {
    // エラーの内部情報は、画面に出さない。message は、種類を示すだけ
    super(kind);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: init.body ? { "Content-Type": "application/json" } : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ApiError("network");
  }

  if (response.status === 404) throw new ApiError("not_found");
  if (response.status === 422) {
    const body = await response.json().catch(() => null);
    throw new ApiError("invalid", Array.isArray(body?.errors) ? body.errors : []);
  }
  if (!response.ok) throw new ApiError("server");
  if (response.status === 204) return undefined as T;

  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError("server");
  }
}

export type ListParams = {
  q: string;
  categoryId: number | null;
  favoriteOnly: boolean;
  sort: Sort;
};

export const api = {
  categories: () => request<Category[]>("/api/categories"),

  list: ({ q, categoryId, favoriteOnly, sort }: ListParams) => {
    const params = new URLSearchParams({ sort });
    if (q) params.set("q", q);
    if (categoryId !== null) params.set("category_id", String(categoryId));
    if (favoriteOnly) params.set("favorite", "true");
    return request<RecipeListItem[]>(`/api/recipes?${params}`);
  },

  get: (id: number) => request<Recipe>(`/api/recipes/${id}`),

  create: (input: RecipeInput) =>
    request<Recipe>("/api/recipes", { method: "POST", body: JSON.stringify(input) }),

  update: (id: number, input: RecipeInput) =>
    request<Recipe>(`/api/recipes/${id}`, { method: "PUT", body: JSON.stringify(input) }),

  remove: (id: number) => request<void>(`/api/recipes/${id}`, { method: "DELETE" }),

  setFavorite: (id: number, isFavorite: boolean) =>
    request<{ id: number; is_favorite: boolean }>(`/api/recipes/${id}/favorite`, {
      method: "PATCH",
      body: JSON.stringify({ is_favorite: isFavorite }),
    }),

  /** 全レシピ(書き出し。入力候補の元データにも使う) */
  exportAll: () => request<ExportRecipe[]>("/api/recipes/export"),
};
