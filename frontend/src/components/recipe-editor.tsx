"use client";

// S-03 登録(複製を含む) / S-04 編集。読み込み(カテゴリ、元のレシピ)と、保存の通信を受け持つ。
// 保存後の移動と、離れるときの確認は、フォーム(RecipeForm)が受け持つ。

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { RecipeForm } from "@/components/recipe-form";
import { Loading, NotFound, Offline } from "@/components/states";
import { api, ApiError } from "@/lib/api";
import { parseId } from "@/lib/format";
import { copyName, emptyForm, recipeToForm, type FormState } from "@/lib/recipe-form";
import type { Category, RecipeInput } from "@/lib/types";

type Loaded = { categories: Category[]; form: FormState; sourceName?: string };
type View =
  | { status: "loading" }
  | { status: "offline" }
  | { status: "not_found" }
  | { status: "ready"; data: Loaded };

/** 読み込みの共通部分。load が失敗したら、種類に応じた表示にする */
function useLoader(load: () => Promise<Loaded>, deps: unknown[]) {
  const [view, setView] = useState<View>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    load().then(
      (data) => !cancelled && setView({ status: "ready", data }),
      (error) => {
        if (cancelled) return;
        setView({ status: error instanceof ApiError && error.kind === "not_found" ? "not_found" : "offline" });
      },
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, reloadKey]);

  const reload = useCallback(() => {
    setView({ status: "loading" });
    setReloadKey((key) => key + 1);
  }, []);
  return { view, reload };
}

/** /recipes/new(複製のときは /recipes/new?from=番号) */
export function RecipeNew() {
  const raw = useSearchParams().get("from");
  const from = parseId(raw);
  // ?from= があるのに、番号として読めないときは、元のレシピが見つからない扱い
  if (raw !== null && from === null) return <NotFound />;
  return <NewLoaded key={from ?? "new"} from={from} />;
}

function NewLoaded({ from }: { from: number | null }) {
  const { view, reload } = useLoader(async () => {
    if (from === null) return { categories: await api.categories(), form: emptyForm() };
    const [categories, source] = await Promise.all([api.categories(), api.get(from)]);
    // お気に入りは引き継がない(フォームに、その項目がない)
    const form = { ...recipeToForm(source), name: copyName(source.name) };
    return { categories, form, sourceName: source.name };
  }, [from]);

  if (view.status === "loading") return <Loading />;
  if (view.status === "offline") return <Offline onRetry={reload} />;
  if (view.status === "not_found") return <NotFound />;

  async function submit(input: RecipeInput) {
    const created = await api.create(input);
    return { href: `/recipes/detail?id=${created.id}`, notice: "登録しました" };
  }

  return (
    <RecipeForm
      heading="レシピの登録"
      note={view.data.sourceName ? `「${view.data.sourceName}」をもとに登録します` : undefined}
      initial={view.data.form}
      categories={view.data.categories}
      cancelHref={from === null ? "/" : `/recipes/detail?id=${from}`}
      onSubmit={submit}
    />
  );
}

/** /recipes/edit?id=番号 */
export function RecipeEdit() {
  const id = parseId(useSearchParams().get("id"));
  if (id === null) return <NotFound />;
  return <EditLoaded key={id} id={id} />;
}

function EditLoaded({ id }: { id: number }) {
  const { view, reload } = useLoader(async () => {
    const [categories, recipe] = await Promise.all([api.categories(), api.get(id)]);
    return { categories, form: recipeToForm(recipe) };
  }, [id]);

  if (view.status === "loading") return <Loading />;
  if (view.status === "offline") return <Offline onRetry={reload} />;
  if (view.status === "not_found") return <NotFound />;

  async function submit(input: RecipeInput) {
    await api.update(id, input);
    return { href: `/recipes/detail?id=${id}`, notice: "保存しました" };
  }

  return (
    <RecipeForm
      heading="レシピの編集"
      initial={view.data.form}
      categories={view.data.categories}
      cancelHref={`/recipes/detail?id=${id}`}
      onSubmit={submit}
    />
  );
}
