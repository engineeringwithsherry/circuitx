"use client";

import { BlockMath, InlineMath } from "react-katex";

export function Math({ children, block = false }: { children: string; block?: boolean }) {
  return block ? <BlockMath math={children} /> : <InlineMath math={children} />;
}
