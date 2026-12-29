"use client";
import * as React from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** “Request changes” with the comment the reviewer has to give. */
export function RequestChanges({ onSend, disabled }: { onSend: (note: string) => void; disabled?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [note, setNote] = React.useState("");
  const id = React.useId();
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><Button type="button" size="sm" variant="secondary" disabled={disabled}><X /> Request changes</Button></PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-2 p-3">
        <Label htmlFor={id}>What needs to change?</Label>
        <Textarea id={id} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="flex justify-end"><Button type="button" size="sm" disabled={disabled || !note.trim()} onClick={() => { setOpen(false); onSend(note.trim()); setNote(""); }}>Send back</Button></div>
      </PopoverContent>
    </Popover>
  );
}
