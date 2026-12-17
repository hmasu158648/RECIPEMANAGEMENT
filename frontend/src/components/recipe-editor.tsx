"use client";

// S-03 登録 / S-04 編集。読み込み(カテゴリ、編集では対象のレシピ)と、保存の通信を受け持つ。

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/app-provider";
import { RecipeForm } from "@/components/recipe-form";
import { Loading, NotFound, Offline } from "@/components/states";
import { api, ApiError } from "@/lib/api";
import { parseId } from "@/lib/format";
import { emptyForm, recipeToForm, type FormState } from "@/lib/recipe-form";
import type { Category, RecipeInput } from "@/lib/types";

type Loaded = { categories: Category[]; form: FormState; name: string };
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

export function RecipeNew() {
  const router = useRouter();
  const { notify } = useApp();
  const { view, reload } = useLoader(
    async () => ({ categories: await api.categories(), form: emptyForm(), name: "" }),
    [],
  );

  if (view.status === "loading") return <Loading />;
  if (view.status === "offline") return <Offline onRetry={reload} />;
  if (view.status === "not_found") return <NotFound />;

  async function submit(input: RecipeInput) {
    const created = await api.create(input);
    notify("登録しました");
    router.push(`/recipes/detail?id=${created.id}`);
  }

  return (
    <RecipeForm
      heading="レシピの登録"
      initial={view.data.form}
      categories={view.data.categories}
      cancelHref="/"
      onSubmit={submit}
    />
  );
}

export function RecipeEdit() {
  const id = parseId(useSearchParams().get("id"));
  if (id === null) return <NotFound />;
  return <EditLoaded key={id} id={id} />;
}

function EditLoaded({ id }: { id: number }) {
  const router = useRouter();
  const { notify } = useApp();
  const { view, reload } = useLoader(async () => {
    const [categories, recipe] = await Promise.all([api.categories(), api.get(id)]);
    return { categories, form: recipeToForm(recipe), name: recipe.name };
  }, [id]);

  if (view.status === "loading") return <Loading />;
  if (view.status === "offline") return <Offline onRetry={reload} />;
  if (view.status === "not_found") return <NotFound />;

  async function submit(input: RecipeInput) {
    await api.update(id, input);
    notify("保存しました");
    router.push(`/recipes/detail?id=${id}`);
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
