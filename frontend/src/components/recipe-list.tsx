"use client";

// S-01 一覧(docs/requirements/screens.md の3章)。
// 検索の入力候補(F-12)は、検索欄の下に重ねて出す(lib/suggest.ts、lib/reader.ts)。

import { ChefHat } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { BookmarkButton } from "@/components/bookmark-button";
import { useApp } from "@/components/app-provider";
import { Loading, Offline } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/api";
import { categoryIcon, SORT_OPTIONS, withIcon } from "@/lib/category";
import { exportRecipes } from "@/lib/export";
import { loadReader, readingOf } from "@/lib/reader";
import { staggerIn, useGSAP } from "@/lib/motion";
import { suggest, type Suggestion } from "@/lib/suggest";
import type { Category, ExportRecipe, RecipeListItem, Sort } from "@/lib/types";

const ALL = "all";

type View =
  | { status: "loading" }
  | { status: "offline" }
  | { status: "ready"; recipes: RecipeListItem[]; total: number };

export function RecipeList() {
  const { filters, setFilters, showAlert } = useApp();
  const { query, categoryId, favoriteOnly, sort } = filters;

  const [categories, setCategories] = useState<Category[]>([]);
  const [view, setView] = useState<View>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  // 検索欄に入力中の文字(実行済みの言葉は、filters.query)
  const [draft, setDraft] = useState(query);
  const [exporting, setExporting] = useState(false);

  // 入力候補。元データは、全レシピの書き出し(レシピ名と材料名が入っている)
  const [source, setSource] = useState<ExportRecipe[]>([]);
  const [open, setOpen] = useState(false); // 候補を出していてよいか(Esc、外を押す、選ぶ、で閉じる)
  const [active, setActive] = useState(-1); // ↑ ↓ で選んでいる候補(選んでいなければ -1)
  const [readerVersion, setReaderVersion] = useState(0); // 読みが使えるようになったら、候補を作り直す

  // 一覧の中身(顔ぶれと並び)が変わったときだけ、行を順に出す。しおりの切り替えでは動かさない
  const listRef = useRef<HTMLUListElement>(null);
  const listKey = view.status === "ready" ? view.recipes.map((r) => r.id).join(",") : "";
  useGSAP(
    () => {
      if (listKey && listRef.current) staggerIn(listRef.current.children, listRef.current.children.length);
    },
    { dependencies: [listKey] },
  );
  const stopWaiting = useRef<(() => void) | null>(null);

  useEffect(() => {
    api
      .exportAll()
      .then(setSource)
      .catch(() => {}); // 失敗しても、候補が出ないだけ(エラーは出さない)
  }, [reloadKey]);

  useEffect(() => () => stopWaiting.current?.(), []);

  const items = useMemo(
    () => (open ? suggest(draft, source, readingOf) : []),
    // readerVersion: 読みが使えるようになったときに、作り直す
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, draft, source, readerVersion],
  );

  // カテゴリは、初めに1回だけ読む。失敗しても、一覧の読み込みの側で知らせる
  useEffect(() => {
    api
      .categories()
      .then(setCategories)
      .catch(() => {});
  }, [reloadKey]);

  // 一覧は、条件が変わるたびに読み直す。古い応答は、捨てる
  useEffect(() => {
    let cancelled = false;
    const hasFilters = query !== "" || categoryId !== null || favoriteOnly;
    (async () => {
      try {
        const [recipes, all] = await Promise.all([
          api.list({ q: query, categoryId, favoriteOnly, sort }),
          // 条件があるときは、全体の件数も知りたい(0件の文言、書き出しの可否のため)
          hasFilters
            ? api.list({ q: "", categoryId: null, favoriteOnly: false, sort: "newest" })
            : null,
        ]);
        if (!cancelled) {
          setView({ status: "ready", recipes, total: (all ?? recipes).length });
        }
      } catch {
        if (!cancelled) setView({ status: "offline" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [query, categoryId, favoriteOnly, sort, reloadKey]);

  const reload = useCallback(() => {
    setView({ status: "loading" });
    setReloadKey((key) => key + 1);
  }, []);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    showAlert("");
    setOpen(false);
    setFilters({ query: draft.trim() });
  }

  function choose(item: Suggestion) {
    setDraft(item.text);
    setOpen(false);
    setActive(-1);
    setFilters({ query: item.text });
  }

  function onSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return; // 変換中のキーは、日本語の入力の操作に使う
    if (items.length === 0) return;
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false); // 検索欄の文字は、そのまま
      setActive(-1);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((active + 1) % items.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive(active <= 0 ? items.length - 1 : active - 1);
    } else if (event.key === "Enter" && active >= 0) {
      event.preventDefault();
      choose(items[active]);
    }
  }

  function onDraftChange(value: string) {
    setDraft(value);
    setOpen(true);
    setActive(-1);
    // 空(または空白だけ)にしたら、[検索] を押さなくても、すぐに解除する
    if (value.trim() === "" && query !== "") setFilters({ query: "" });
  }

  function clearSearch() {
    setDraft("");
    if (query !== "") setFilters({ query: "" });
  }

  async function toggleFavorite(recipe: RecipeListItem) {
    showAlert("");
    try {
      const result = await api.setFavorite(recipe.id, !recipe.is_favorite);
      setView((current) => {
        if (current.status !== "ready") return current;
        const recipes = current.recipes
          // 「お気に入りのみ」のときに解除したら、その行は一覧から外す
          .filter((r) => !(favoriteOnly && r.id === recipe.id && !result.is_favorite))
          .map((r) => (r.id === recipe.id ? { ...r, is_favorite: result.is_favorite } : r));
        return { ...current, recipes };
      });
    } catch {
      showAlert("操作できませんでした"); // 表示は、操作前のまま
    }
  }

  async function onExport() {
    showAlert("");
    setExporting(true);
    try {
      await exportRecipes();
    } catch {
      showAlert("書き出せませんでした");
    } finally {
      setExporting(false);
    }
  }

  const total = view.status === "ready" ? view.total : null;
  const categoryItems = [
    { value: ALL, label: "すべて" },
    ...categories.map((c) => ({ value: String(c.id), label: withIcon(c.name) })),
  ];

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <ChefHat size={30} strokeWidth={2.25} className="text-primary" aria-hidden="true" />
          レシピ管理
        </h1>
        <div className="flex gap-2">
          <Button
            variant="outline"
            disabled={total === 0 || exporting}
            title="全レシピを JSON ファイルとして保存"
            onClick={onExport}
          >
            書き出し
          </Button>
          <Link href="/recipes/new" className={buttonVariants()}>
            新規登録
          </Link>
        </div>
      </div>

      <form onSubmit={onSubmit} role="search" className="mb-3 flex gap-2">
        <div className="relative flex-1">
          <Input
            type="text"
            value={draft}
            maxLength={100}
            aria-label="レシピ名・材料名で検索"
            placeholder="レシピ名・材料名で検索"
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={items.length > 0}
            aria-controls="suggestions"
            aria-activedescendant={active >= 0 ? `suggestion-${active}` : undefined}
            onFocus={() => {
              // 初めて触れたときに、漢字の読みの辞書を読み込み始める
              stopWaiting.current ??= loadReader(() => setReaderVersion((v) => v + 1));
            }}
            onBlur={() => setOpen(false)}
            onKeyDown={onSearchKeyDown}
            onChange={(event) => onDraftChange(event.target.value)}
            className="pr-9"
          />
          {draft !== "" && (
            <button
              type="button"
              aria-label="検索の言葉を消す"
              title="検索の言葉を消す"
              onClick={clearSearch}
              className="absolute top-1/2 right-1 flex size-7 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-accent"
            >
              ×
            </button>
          )}
          {items.length > 0 && (
            <ul
              id="suggestions"
              role="listbox"
              aria-label="検索の候補"
              className="absolute top-full right-0 left-0 z-20 mt-1 overflow-hidden rounded-lg border border-border bg-popover py-1 shadow-md"
            >
              {items.map((item, index) => (
                <li
                  key={item.text}
                  id={`suggestion-${index}`}
                  role="option"
                  aria-selected={index === active}
                  // mousedown で選ぶ(検索欄から、フォーカスを外さないため)
                  onMouseDown={(event) => {
                    event.preventDefault();
                    choose(item);
                  }}
                  className={`cursor-pointer px-3 py-1.5 text-sm ${index === active ? "bg-accent" : "hover:bg-accent"}`}
                >
                  {item.text}
                  {item.kind && <span className="ml-1 text-muted-foreground">({item.kind})</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
        <Button type="submit">検索</Button>
      </form>

      <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <div className="flex items-center gap-2">
          <span>カテゴリ</span>
          <Select
            items={categoryItems}
            value={categoryId === null ? ALL : String(categoryId)}
            onValueChange={(value) =>
              setFilters({ categoryId: value === ALL || value === null ? null : Number(value) })
            }
          >
            <SelectTrigger aria-label="カテゴリ" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {categoryItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <label className="flex items-center gap-2">
          <Checkbox
            checked={favoriteOnly}
            onCheckedChange={(checked) => setFilters({ favoriteOnly: checked })}
          />
          お気に入りのみ
        </label>

        <div className="flex items-center gap-2">
          <span>並び</span>
          <Select
            items={SORT_OPTIONS}
            value={sort}
            onValueChange={(value) => value && setFilters({ sort: value as Sort })}
          >
            <SelectTrigger aria-label="並び" className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {view.status === "loading" && <Loading />}
      {view.status === "offline" && <Offline onRetry={reload} />}
      {view.status === "ready" && (
        <>
          <p aria-live="polite" className="mb-2 text-sm text-muted-foreground">
            {countText(view.recipes.length, query, categoryId !== null || favoriteOnly)}
          </p>
          {view.recipes.length === 0 ? (
            <Empty noRecipesAtAll={view.total === 0} />
          ) : (
            <ul ref={listRef} className="divide-y divide-border rounded-lg border border-border bg-card">
              {view.recipes.map((recipe) => (
                <li key={recipe.id} className="flex items-center gap-1 pl-2">
                  <BookmarkButton
                    recipeName={recipe.name}
                    isFavorite={recipe.is_favorite}
                    onToggle={() => toggleFavorite(recipe)}
                  />
                  <Link
                    href={`/recipes/detail?id=${recipe.id}`}
                    className="flex flex-1 items-center gap-3 py-3 pr-4 hover:text-primary"
                  >
                    <span className="flex-1 font-medium">{recipe.name}</span>
                    <span className="text-sm text-muted-foreground">
                      <span aria-hidden="true">{categoryIcon(recipe.category.name)} </span>
                      {recipe.category.name}
                    </span>
                    <span className="w-14 text-right text-sm text-muted-foreground">
                      {recipe.cook_minutes ? `${recipe.cook_minutes}分` : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function countText(count: number, query: string, filtered: boolean): string {
  if (query) return `「${query}」で ${count}件`;
  if (filtered) return `絞り込み: ${count}件`;
  return `全部で ${count}件`;
}

function Empty({ noRecipesAtAll }: { noRecipesAtAll: boolean }) {
  if (noRecipesAtAll) {
    return (
      <div className="px-4 py-12 text-center text-muted-foreground">
        <p className="mb-4">レシピがまだありません</p>
        <Link href="/recipes/new" className={buttonVariants()}>
          新規登録
        </Link>
      </div>
    );
  }
  return <p className="px-4 py-12 text-center text-muted-foreground">条件に合うレシピはありません</p>;
}
