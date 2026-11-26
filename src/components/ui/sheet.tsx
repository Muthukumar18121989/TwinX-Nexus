"use client";
import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";

/** Right-side drawer used for row details. */
export function Sheet({
  open, onOpenChange, title, subtitle, children, actions, width = 560,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  actions?: React.ReactNode;
  width?: number;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <DialogPrimitive.Portal forceMount>
            <DialogPrimitive.Overlay asChild forceMount>
              <motion.div
                className="fixed inset-0 z-40 bg-black/20"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
              />
            </DialogPrimitive.Overlay>
            <DialogPrimitive.Content asChild forceMount>
              <motion.aside
                className="fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-border bg-surface-raised shadow-lg focus:outline-none"
                style={{ maxWidth: width }}
                initial={{ x: "100%" }}
                animate={{ x: 0 }}
                exit={{ x: "100%" }}
                transition={{ type: "spring", damping: 32, stiffness: 340 }}
              >
                <header className="flex items-start gap-3 border-b border-border px-6 py-4">
                  <div className="min-w-0 flex-1">
                    <DialogPrimitive.Title className="truncate text-base font-semibold tracking-tight">{title}</DialogPrimitive.Title>
                    <DialogPrimitive.Description className="mt-0.5 text-[13px] text-fg-muted">{subtitle ?? ""}</DialogPrimitive.Description>
                  </div>
                  {actions}
                  <DialogPrimitive.Close className="rounded-md p-1.5 text-fg-subtle hover:bg-surface-hover hover:text-fg" aria-label="Close panel">
                    <X className="size-4" />
                  </DialogPrimitive.Close>
                </header>
                <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
              </motion.aside>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </DialogPrimitive.Root>
  );
}
