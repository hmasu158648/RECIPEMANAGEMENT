"use client";

import { useEffect, useState } from "react";

type Status = "loading" | "ok" | "error";

const MESSAGES: Record<Status, string> = {
  loading: "読み込み中…",
  ok: "サーバーに接続できました",
  error: "サーバーに接続できませんでした。時間をおいて、もう一度お試しください。",
};

// 開発環境の確認用の画面。レシピの画面は、フェーズ5で作る。
export default function Home() {
  const [status, setStatus] = useState<Status>("loading");

  useEffect(() => {
    // 10秒を超えたら、接続できなかったとみなす(画面仕様の6章)
    fetch("/api/health", { signal: AbortSignal.timeout(10_000) })
      .then((response) => setStatus(response.ok ? "ok" : "error"))
      .catch(() => setStatus("error"));
  }, []);

  return (
    <main className="mx-auto w-full max-w-3xl p-8">
      <h1 className="mb-4 text-2xl font-bold">レシピ管理</h1>
      <p role="status">{MESSAGES[status]}</p>
    </main>
  );
}
