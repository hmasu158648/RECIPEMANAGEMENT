import type { Metadata } from "next";
import { Suspense } from "react";
import { RecipeDetail } from "@/components/recipe-detail";
import { Loading } from "@/components/states";

// useSearchParams を使う部品は、静的エクスポートのために Suspense で包む
export const metadata: Metadata = { title: "レシピの詳細" };

export default function DetailPage() {
  return (
    <Suspense fallback={<Loading />}>
      <RecipeDetail />
    </Suspense>
  );
}
