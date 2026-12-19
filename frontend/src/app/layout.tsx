import type { Metadata } from "next";
import { AppProvider } from "@/components/app-provider";
import { Banners } from "@/components/banners";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "レシピ管理", template: "%s | レシピ管理" },
  description: "学習用のレシピ管理アプリ",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <AppProvider>
          <Banners />
          <main className="mx-auto w-[880px] px-4 pt-6 pb-16">{children}</main>
        </AppProvider>
      </body>
    </html>
  );
}
