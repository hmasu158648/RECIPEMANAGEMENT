"use client";

// 「はい」「いいえ」の確認。ブラウザ標準の <dialog> を使う(Esc で閉じる、背後は操作できない)。
// 「いいえ」を先に選んだ状態にして、うっかり Enter で進まないようにする。

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";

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

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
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
        <Button type="button" variant="outline" autoFocus onClick={onNo}>
          {noLabel}
        </Button>
      </div>
    </dialog>
  );
}
