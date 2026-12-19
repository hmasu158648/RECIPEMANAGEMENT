import type { Metadata } from "next";
import { Suspense } from "react";
import { RecipeEdit } from "@/components/recipe-editor";
import { Loading } from "@/components/states";

// useSearchParams を使う部品は、静的エクスポートのために Suspense で包む
export const metadata: Metadata = { title: "レシピの編集" };

export default function EditPage() {
  return (
    <Suspense fallback={<Loading />}>
      <RecipeEdit />
    </Suspense>
  );
}
