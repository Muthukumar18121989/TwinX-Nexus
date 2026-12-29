"use client";
import * as React from "react";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";

let queue: Promise<unknown> = Promise.resolve(); // Mermaid keeps global state, so diagrams render one at a time.

/** Draws Mermaid text. Loaded on demand, and in strict mode so diagram text can't run scripts or add links. */
export function MermaidView({ source, title, className }: { source: string; title: string; className?: string }) {
  const { resolvedTheme } = useTheme();
  const id = `mmd-${React.useId().replace(/[^\w-]/g, "")}`;
  const [svg, setSvg] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      queue = queue.then(async () => {
        if (!live) return;
        try {
          const { default: mermaid } = await import("mermaid");
          mermaid.initialize({ startOnLoad: false, securityLevel: "strict", suppressErrorRendering: true, theme: resolvedTheme === "dark" ? "dark" : "neutral", fontFamily: "inherit" });
          const r = await mermaid.render(id, source);
          if (live) { setSvg(r.svg); setError(null); }
        } catch (e) {
          if (live) setError(e instanceof Error ? e.message.split("\n").slice(0, 4).join("\n") : "This diagram couldn’t be drawn.");
        }
      });
    }, 200);
    return () => { live = false; clearTimeout(t); };
  }, [source, resolvedTheme, id]);
  if (error) return <pre role="alert" className="whitespace-pre-wrap p-4 text-left font-mono text-[12px] text-danger">{error}</pre>;
  if (!svg) return <div className={cn("animate-pulse", className)} aria-label="Drawing the diagram" />;
  // The SVG comes from Mermaid's strict mode, which sanitises it.
  return <div role="img" aria-label={title} className={className} dangerouslySetInnerHTML={{ __html: svg }} />;
}
