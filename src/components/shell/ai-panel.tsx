"use client";
import { AnimatePresence, motion } from "motion/react";
import { Sparkles, X, ArrowUp } from "lucide-react";
import type { SwitcherProject } from "@/server/projects";

/** Slide-over shell for the project AI Assistant; the chat itself is wired in Phase 7. */
export function AiPanel({ open, onClose, project }: { open: boolean; onClose: () => void; project: SwitcherProject | null }) {
  const examples = [
    "What’s the status of the Login screen?",
    "Which screens are blocked in the current sprint?",
    "Create a weekly status report for stakeholders",
  ];
  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          role="complementary"
          aria-label="AI Assistant"
          className="fixed bottom-3 right-3 top-[60px] z-40 flex w-[min(420px,calc(100vw-24px))] flex-col overflow-hidden rounded-xl border border-border bg-surface-raised shadow-lg"
          initial={{ x: 40, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 40, opacity: 0 }}
          transition={{ type: "spring", damping: 30, stiffness: 320 }}
        >
          <div className="hero-surface flex items-center gap-2 border-b border-border px-4 py-3">
            <span className="flex size-7 items-center justify-center rounded-lg bg-brand text-brand-fg">
              <Sparkles className="size-4" />
            </span>
            <div className="flex-1">
              <div className="text-sm font-semibold">AI Assistant</div>
              <div className="text-[12px] text-fg-muted">{project ? `Scoped to ${project.name}` : "Open a project to ask about it"}</div>
            </div>
            <button onClick={onClose} className="rounded-md p-1.5 text-fg-subtle hover:bg-surface-hover hover:text-fg" aria-label="Close AI Assistant">
              <X className="size-4" />
            </button>
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto p-4">
            <p className="text-[13px] text-fg-muted">
              Answers will cite the requirements, screens, sprints and documents they come from, and only use modules you can view.
            </p>
            {examples.map((e) => (
              <div key={e} className="rounded-lg border border-border bg-bg-subtle px-3 py-2 text-[13px] text-fg-muted">
                {e}
              </div>
            ))}
            <p className="pt-2 text-[12px] text-fg-subtle">The assistant is switched on in Phase 7 of the build.</p>
          </div>
          <div className="border-t border-border p-3">
            <div className="flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2">
              <input disabled placeholder="Ask about this project…" className="flex-1 bg-transparent text-[13px] outline-none placeholder:text-fg-subtle" aria-label="Message" />
              <button disabled className="flex size-7 items-center justify-center rounded-md bg-brand text-brand-fg opacity-50" aria-label="Send">
                <ArrowUp className="size-4" />
              </button>
            </div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
