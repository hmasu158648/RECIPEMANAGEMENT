import type { Metadata } from "next";
import { RecipeList } from "@/components/recipe-list";

// 同じ階層のレイアウトの title.template は効かないので、全体を書く
export const metadata: Metadata = { title: { absolute: "レシピの一覧 | レシピ管理" } };

export default function Home() {
  return <RecipeList />;
}
