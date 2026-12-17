"use client";

// S-02 詳細(docs/requirements/screens.md の4章)。
// 番号は URL の ?id=番号 で受け取る(静的エクスポートで表示できるようにするため)。

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/app-provider";
import { BookmarkButton } from "@/components/bookmark-button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Loading, NotFound, Offline } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";
import { categoryIcon } from "@/lib/category";
import { formatJst, ingredientText } from "@/lib/format";
import type { Recipe } from "@/lib/types";

type View =
  | { status: "loading" }
  | { status: "offline" }
  | { status: "not_found" }
  | { status: "ready"; recipe: Recipe };

/** "12" だけを番号とみなす(空、"abc"、"1.5"、"-3" は、見つからない扱い) */
function parseId(raw: string | null): number | null {
  return raw !== null && /^[1-9][0-9]*$/.test(raw) ? Number(raw) : null;
}

export function RecipeDetail() {
  const id = parseId(useSearchParams().get("id"));
  if (id === null) return <NotFound />;
  return <Loaded key={id} id={id} />;
}

function Loaded({ id }: { id: number }) {
  const router = useRouter();
  const { notify, showAlert } = useApp();
  const [view, setView] = useState<View>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.get(id).then(
      (recipe) => !cancelled && setView({ status: "ready", recipe }),
      (error) => {
        if (cancelled) return;
        setView({ status: error instanceof ApiError && error.kind === "not_found" ? "not_found" : "offline" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id, reloadKey]);

  const reload = useCallback(() => {
    setView({ status: "loading" });
    setReloadKey((key) => key + 1);
  }, []);

  if (view.status === "loading") return <Loading />;
  if (view.status === "offline") return <Offline onRetry={reload} />;
  if (view.status === "not_found") return <NotFound />;
  const { recipe } = view;

  async function toggleFavorite() {
    showAlert("");
    try {
      const result = await api.setFavorite(id, !recipe.is_favorite);
      // 更新日は変わらない(お気に入りの切り替えでは、API も更新しない)
      setView({ status: "ready", recipe: { ...recipe, is_favorite: result.is_favorite } });
    } catch {
      showAlert("操作できませんでした");
    }
  }

  async function remove() {
    setConfirming(false);
    showAlert("");
    try {
      await api.remove(id);
      notify("削除しました");
      router.push("/");
    } catch {
      showAlert("操作できませんでした");
    }
  }

  const meta = [
    recipe.category.name,
    recipe.cook_minutes ? `${recipe.cook_minutes}分` : null,
    recipe.servings ? `${recipe.servings}人分` : null,
  ]
    .filter(Boolean)
    .join(" / ");

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <Link href="/" className="inline-flex items-center gap-1 text-primary hover:underline">
          <ArrowLeft aria-hidden="true" className="size-[18px]" strokeWidth={2.5} />
          一覧へ戻る
        </Link>
        <div className="flex gap-2">
          <Link href={`/recipes/edit?id=${id}`} className={buttonVariants({ variant: "outline" })}>
            編集
          </Link>
          <Link href={`/recipes/new?from=${id}`} className={buttonVariants({ variant: "outline" })}>
            複製
          </Link>
          <Button variant="destructive" onClick={() => setConfirming(true)}>
            削除
          </Button>
        </div>
      </div>

      <article className="rounded-lg border border-border bg-card p-6">
        <div className="mb-1 flex items-center justify-between">
          <h1 className="text-2xl font-bold">
            <span aria-hidden="true">{categoryIcon(recipe.category.name)} </span>
            {recipe.name}
          </h1>
          <BookmarkButton
            recipeName={recipe.name}
            isFavorite={recipe.is_favorite}
            onToggle={toggleFavorite}
          />
        </div>
        <p className="text-muted-foreground">{meta}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          作成: {formatJst(recipe.created_at)} / 更新: {formatJst(recipe.updated_at)}
        </p>
        {recipe.description && <p className="mt-4 whitespace-pre-wrap">{recipe.description}</p>}

        <div className="mt-6 grid grid-cols-2 gap-8">
          <section>
            <Heading>材料</Heading>
            <CheckList items={recipe.ingredients.map(ingredientText)} />
          </section>
          <section>
            <Heading>手順</Heading>
            <CheckList items={recipe.steps.map((step) => step.body)} numbered />
          </section>
        </div>
      </article>

      <ConfirmDialog
        open={confirming}
        message="このレシピを削除しますか?"
        onYes={remove}
        onNo={() => setConfirming(false)}
      />
    </div>
  );
}

function Heading({ children }: { children: string }) {
  return (
    <h2 className="mb-2 flex items-baseline gap-2 border-b border-border pb-1 text-lg font-bold">
      {children}
      <span className="text-xs font-normal text-muted-foreground">
        押すと、済みの印を付けられます
      </span>
    </h2>
  );
}

/** 料理中の「済み」の印。行のどこを押しても切り替える。保存はしない */
function CheckList({ items, numbered }: { items: string[]; numbered?: boolean }) {
  const [done, setDone] = useState<Set<number>>(new Set());
  const toggle = (index: number) =>
    setDone((current) => {
      const next = new Set(current);
      if (!next.delete(index)) next.add(index);
      return next;
    });

  return (
    <ul>
      {items.map((text, index) => (
        <li key={index}>
          <button
            type="button"
            aria-pressed={done.has(index)}
            onClick={() => toggle(index)}
            className={`w-full rounded px-2 py-2 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring ${
              done.has(index) ? "text-muted-foreground line-through" : ""
            }`}
          >
            {numbered ? `${index + 1}. ` : ""}
            {text}
          </button>
        </li>
      ))}
    </ul>
  );
}
