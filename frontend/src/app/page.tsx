"use client";

import { useCallback, useEffect, useState } from "react";
import { Loading, Offline } from "@/components/states";
import { api } from "@/lib/api";
import type { Category } from "@/lib/types";

// 開発環境の確認用の画面。レシピの画面は、フェーズ5の次の PR で作る。
export default function Home() {
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    setCategories(null);
    api.categories().then(setCategories, () => setFailed(true));
  }, []);

  // 初回の読み込み。結果を受け取ったあとで状態を変える(同期的に変えない)
  useEffect(() => {
    api.categories().then(setCategories, () => setFailed(true));
  }, []);

  if (failed) return <Offline onRetry={load} />;
  if (!categories) return <Loading />;
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">レシピ管理</h1>
      <p role="status">サーバーに接続できました(カテゴリ {categories.length}件)</p>
    </>
  );
}
