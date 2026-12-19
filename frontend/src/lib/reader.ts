"use client";

// 漢字の読み(カタカナ)を調べる。検索の入力候補(F-12)で、ひらがなの入力から、漢字の名前を探すために使う。
// kuromoji(形態素解析。フォーク版 @patdx/kuromoji)と、その辞書を使う。
//
// - 辞書(gzip で約17.8MB)は、自分のサーバーの /dict/ から読み込む(scripts/copy-dict.mjs が用意する)。
// - 検索欄に初めて触れたときに、読み込みを始める(一覧を開いただけでは、読み込まない)。
// - 読み込めなくても、エラーは画面に出さない。読みを使わず、文字の一致だけで候補を出す。

import type { IpadicFeatures } from "@patdx/kuromoji";

type Tokenizer = { tokenize(text: string): IpadicFeatures[] };

let tokenizer: Tokenizer | null = null;
let state: "idle" | "loading" | "ready" | "failed" = "idle";
const waiting = new Set<() => void>();
const cache = new Map<string, string>();

const DICT_BASE = "/dict/";

/** 辞書のファイルを取り出す。gzip のままのときは、ブラウザの機能(DecompressionStream)で広げる */
async function loadArrayBuffer(url: string): Promise<ArrayBufferLike> {
  const name = url.split("/").pop() ?? "";
  let response = await fetch(`${DICT_BASE}${name}`);
  if (!response.ok && !name.endsWith(".gz")) response = await fetch(`${DICT_BASE}${name}.gz`);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  const buffer = await response.arrayBuffer();
  const head = new Uint8Array(buffer, 0, 2);
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buffer; // gzip ではない
  return new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}

/**
 * 読み込みを始める(2回目以降は、何もしない)。
 * 読めるようになったとき、onReady を呼ぶ(いまの候補を出し直すため)。戻り値で、登録を取り消せる。
 */
export function loadReader(onReady: () => void): () => void {
  waiting.add(onReady);
  if (state === "idle") {
    state = "loading";
    import("@patdx/kuromoji")
      .then((module) => new module.TokenizerBuilder({ loader: { loadArrayBuffer } }).build())
      .then((built) => {
        tokenizer = built;
        state = "ready";
        waiting.forEach((callback) => callback());
      })
      .catch((error) => {
        state = "failed";
        console.warn("kuromoji を読み込めませんでした(文字の一致だけで候補を出します)", error);
      });
  } else if (state === "ready") {
    onReady();
  }
  return () => {
    waiting.delete(onReady);
  };
}

/** 漢字の読み(カタカナ)。読み込み前、読めないときは、空文字 */
export function readingOf(text: string): string {
  if (!tokenizer) return "";
  const cached = cache.get(text);
  if (cached !== undefined) return cached;
  let reading = "";
  try {
    reading = tokenizer
      .tokenize(text)
      .map((token) => (token.reading && token.reading !== "*" ? token.reading : token.surface_form))
      .join("");
  } catch (error) {
    console.warn("読みを調べられませんでした", error);
  }
  cache.set(text, reading);
  return reading;
}
