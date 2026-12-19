"use client";

// 入力途中で画面を離れようとしたときの確認(docs/requirements/screens.md の5章)。
//
// - タブを閉じる・再読み込み: ブラウザ標準の確認(beforeunload)。文言はブラウザが決める
// - ブラウザの「戻る」: 内容を変えた時点で、履歴に同じ URL の「見張り番」を1つ足しておく。
//   「戻る」を押すと見張り番が外れて、画面はそのまま(URL も同じ)なので、そこで確認を出す。
//   [とどまる] なら見張り番を足し直し、[移動する] なら、もう一度戻る。
// - 保存のあと、[キャンセル]: go() で移る。見張り番が残っているときは、履歴を置き換えて、余分な履歴を残さない。

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

export function useLeaveGuard(dirty: boolean) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const sentinel = useRef(false); // 見張り番が履歴に入っているか
  const released = useRef(false); // 確認を、もう出さない(保存した、キャンセルした、移動を選んだ)

  // タブを閉じる・再読み込み
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (released.current) return;
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  // 「戻る」
  useEffect(() => {
    if (!dirty) return;
    // 開発モードで効果が2回動いても、見張り番は1つだけにする
    if (!sentinel.current) {
      window.history.pushState(window.history.state, "", window.location.href);
      sentinel.current = true;
    }
    const onPopState = () => {
      if (released.current) return;
      sentinel.current = false; // 戻ったので、見張り番は外れた
      setConfirming(true);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [dirty]);

  /** [とどまる]: 見張り番を足し直す */
  const stay = useCallback(() => {
    setConfirming(false);
    if (!sentinel.current) {
      window.history.pushState(window.history.state, "", window.location.href);
      sentinel.current = true;
    }
  }, []);

  /** [移動する]: もう一度戻る */
  const leave = useCallback(() => {
    released.current = true;
    setConfirming(false);
    window.history.back();
  }, []);

  /** 確認なしで移る(保存のあと、キャンセル) */
  const go = useCallback(
    (href: string) => {
      released.current = true;
      if (sentinel.current) router.replace(href);
      else router.push(href);
    },
    [router],
  );

  return { confirming, stay, leave, go };
}
