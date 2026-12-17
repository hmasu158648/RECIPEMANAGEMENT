// 共通の状態表示(画面仕様の6章)。読み込み中、接続できない、見つからない。

import Link from "next/link";
import { Button } from "@/components/ui/button";

const box = "px-4 py-12 text-center text-muted-foreground";

export function Loading() {
  return (
    <p role="status" className={box}>
      読み込み中…
    </p>
  );
}

/** 一覧・詳細・編集の読み込みに失敗したとき。内部の情報は、出さない */
export function Offline({ onRetry }: { onRetry: () => void }) {
  return (
    <div className={box}>
      <p className="mb-4">サーバーに接続できませんでした。時間をおいて、もう一度お試しください。</p>
      <Button variant="outline" onClick={onRetry}>
        再読み込み
      </Button>
    </div>
  );
}

export function NotFound() {
  return (
    <div className={box}>
      <p className="mb-4">レシピが見つかりません</p>
      <Link href="/" className="text-primary underline">
        一覧へ戻る
      </Link>
    </div>
  );
}
