"use client";

// 画面をまたいで持つ状態。共通のレイアウトに置くため、画面を移っても消えない。
// - 検索・絞り込み・並び順: 詳細などから一覧へ戻っても保つ(再読み込みで、初期化される)
// - 成功のお知らせ: 移った先の画面に出し、3秒で消す
// - エラーのメッセージ: 画面の上部に出す。自動では消さない

import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Sort } from "@/lib/types";

export type Filters = {
  /** 実行済みの検索の言葉(検索欄の入力途中の文字ではない) */
  query: string;
  categoryId: number | null;
  favoriteOnly: boolean;
  sort: Sort;
};

export const INITIAL_FILTERS: Filters = {
  query: "",
  categoryId: null,
  favoriteOnly: false,
  sort: "newest",
};

const NOTICE_MS = 3000;

type Notice = { id: number; text: string };

type AppState = {
  filters: Filters;
  setFilters: (patch: Partial<Filters>) => void;
  /** 成功のお知らせ(移った先の画面に出る。3秒で消える) */
  notice: Notice | null;
  notify: (text: string) => void;
  /** エラーのメッセージ。空文字で消す */
  alertText: string;
  showAlert: (text: string) => void;
};

const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const value = useContext(AppContext);
  if (!value) throw new Error("AppProvider の中で使ってください");
  return value;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [filters, setFiltersState] = useState<Filters>(INITIAL_FILTERS);
  const [pending, setPending] = useState<Notice | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [alertText, setAlertText] = useState("");

  // 画面を移ったとき: エラーを消し、予約してあったお知らせを出す(なければ、今のお知らせを消す)。
  // 「描画の途中で、前の値と比べて状態を直す」形(React の推奨)にしている。
  const [previousPath, setPreviousPath] = useState(pathname);
  if (pathname !== previousPath) {
    setPreviousPath(pathname);
    setAlertText("");
    setNotice(pending);
    setPending(null);
  }

  // お知らせは、3秒で消す
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const setFilters = useCallback(
    (patch: Partial<Filters>) => setFiltersState((current) => ({ ...current, ...patch })),
    [],
  );
  const notify = useCallback((text: string) => setPending({ id: Date.now(), text }), []);
  const showAlert = useCallback((text: string) => {
    setAlertText(text);
    if (text) window.scrollTo(0, 0);
  }, []);

  const value = useMemo(
    () => ({ filters, setFilters, notice, notify, alertText, showAlert }),
    [filters, setFilters, notice, notify, alertText, showAlert],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
