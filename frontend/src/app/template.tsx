"use client";

// 画面を移るたびに作り直される(Next.js の template)。表示のたびに、ふわっと現れる。

import { useRef } from "react";
import { fadeUp, useGSAP } from "@/lib/motion";

export default function Template({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(() => fadeUp(ref.current), { scope: ref });
  return <div ref={ref} className="page-enter">{children}</div>;
}
