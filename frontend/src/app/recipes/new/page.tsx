import { Suspense } from "react";
import { RecipeNew } from "@/components/recipe-editor";
import { Loading } from "@/components/states";

// useSearchParams(?from=)を使う部品は、静的エクスポートのために Suspense で包む
export default function NewPage() {
  return (
    <Suspense fallback={<Loading />}>
      <RecipeNew />
    </Suspense>
  );
}
