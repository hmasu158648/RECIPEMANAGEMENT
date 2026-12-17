"use client";

// 画面の上部に出す、成功のお知らせ(緑)とエラーのメッセージ(赤)。
// 読み上げに対応するため、領域は常に置き、中身だけを切り替える(aria-live)。

import { useApp } from "@/components/app-provider";

export function Banners() {
  const { notice, alertText } = useApp();
  return (
    <>
      <div
        role="status"
        aria-live="polite"
        hidden={!notice}
        className="border-b border-success bg-success-soft px-4 py-2.5 text-center text-success"
      >
        {notice?.text}
      </div>
      <div
        role="alert"
        hidden={!alertText}
        className="border-b border-destructive bg-danger-soft px-4 py-2.5 text-center text-destructive"
      >
        {alertText}
      </div>
    </>
  );
}
