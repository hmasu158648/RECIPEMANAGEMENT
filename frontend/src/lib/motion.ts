// アニメーションの共通部品(GSAP)。
// 「動きを減らす」設定(prefers-reduced-motion)のときは、動かさない。
// 動かす前に、必ず canAnimate() を確かめる。

import gsap from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

export { gsap, useGSAP };

export function canAnimate(): boolean {
  return typeof window !== "undefined" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** 動かし終えたあと、GSAP がつけた style を外す(レイアウトを元に戻すため) */
export const CLEAR = "opacity,transform";

/** 上から降りてくる(通知・警告) */
export function dropIn(target: gsap.TweenTarget) {
  if (!canAnimate()) return;
  gsap.fromTo(target, { y: -24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, ease: "power2.out", clearProps: CLEAR });
}

/** ふわっと現れる(画面の切り替え)。最初の透明は CSS(.page-enter)で用意してあるので、opacity は 1 のまま残す */
export function fadeUp(target: gsap.TweenTarget) {
  if (!canAnimate()) return;
  gsap.fromTo(target, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.45, ease: "power2.out", clearProps: "transform" });
}

/** 小さく上から、ふわっと現れる(入力の誤りの文字) */
export function fadeIn(target: gsap.TweenTarget) {
  if (!canAnimate()) return;
  gsap.fromTo(target, { opacity: 0, y: -4 }, { opacity: 1, y: 0, duration: 0.3, ease: "power1.out", clearProps: CLEAR });
}

/** 行をずらして順に現れる(一覧) */
export function staggerIn(targets: gsap.TweenTarget, count: number) {
  if (!canAnimate()) return;
  gsap.from(targets, {
    opacity: 0,
    y: 10,
    duration: 0.3,
    ease: "power2.out",
    clearProps: CLEAR,
    stagger: { amount: Math.min(0.5, count * 0.03) },
  });
}
