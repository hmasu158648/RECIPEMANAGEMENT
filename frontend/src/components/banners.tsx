"use client";

// 画面の上部に出す、成功のお知らせ(緑)とエラーのメッセージ(赤)。
// 読み上げに対応するため、領域は常に置き、中身だけを切り替える(aria-live)。

import { useRef } from "react";
import { useApp } from "@/components/app-provider";
import { dropIn, useGSAP } from "@/lib/motion";

export function Banners() {
  const { notice, alertText } = useApp();
  const noticeRef = useRef<HTMLDivElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  // 出るときだけ、上から降りてくる(消えるときは動かさない)
  useGSAP(() => { if (notice) dropIn(noticeRef.current); }, { dependencies: [notice] });
  useGSAP(() => { if (alertText) dropIn(alertRef.current); }, { dependencies: [alertText] });
  return (
    <>
      <div
        ref={noticeRef}
        role="status"
        aria-live="polite"
        hidden={!notice}
        className="border-b border-success bg-success-soft px-4 py-2.5 text-center text-success"
      >
        {notice?.text}
      </div>
      <div
        ref={alertRef}
        role="alert"
        hidden={!alertText}
        className="border-b border-destructive bg-danger-soft px-4 py-2.5 text-center text-destructive"
      >
        {alertText}
      </div>
    </>
  );
}
