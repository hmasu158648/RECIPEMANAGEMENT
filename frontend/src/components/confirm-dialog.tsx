"use client";

// 「はい」「いいえ」の確認。ブラウザ標準の <dialog> を使う(Esc で閉じる、背後は操作できない)。
// 「いいえ」を先に選んだ状態にして、うっかり Enter で進まないようにする。

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { canAnimate, CLEAR, gsap } from "@/lib/motion";

type Props = {
  open: boolean;
  message: string;
  yesLabel?: string;
  noLabel?: string;
  onYes: () => void;
  onNo: () => void;
};

export function ConfirmDialog({ open, message, yesLabel = "はい", noLabel = "いいえ", onYes, onNo }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  const wantOpen = useRef(open);

  useEffect(() => {
    wantOpen.current = open;
    const dialog = ref.current;
    if (!dialog) return;
    gsap.killTweensOf(dialog);
    if (open) {
      if (!dialog.open) {
        dialog.showModal();
        // 「いいえ」を先に選んだ状態にする(React の autoFocus は、閉じている <dialog> の中では効かないため、ここで合わせる)
        dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
      }
      if (canAnimate()) {
        gsap.fromTo(dialog, { opacity: 0, y: -12 }, { opacity: 1, y: 0, duration: 0.2, ease: "power2.out", clearProps: CLEAR });
      }
    } else if (dialog.open) {
      // 消える動きのあとで閉じる(その間に開き直されたら、閉じない)
      const finish = () => {
        if (!wantOpen.current && dialog.open) dialog.close();
        gsap.set(dialog, { clearProps: CLEAR });
      };
      if (canAnimate()) gsap.to(dialog, { opacity: 0, y: -8, duration: 0.15, ease: "power1.in", onComplete: finish });
      else finish();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        event.preventDefault(); // Esc は「いいえ」と同じ扱い
        onNo();
      }}
      className="m-auto w-96 rounded-lg border border-border bg-card p-6 text-card-foreground shadow-lg backdrop:bg-black/30"
    >
      <p className="mb-6">{message}</p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="destructive" onClick={onYes}>
          {yesLabel}
        </Button>
        <Button type="button" variant="outline" data-autofocus onClick={onNo}>
          {noLabel}
        </Button>
      </div>
    </dialog>
  );
}
