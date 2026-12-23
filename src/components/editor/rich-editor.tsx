"use client";
import * as React from "react";
import { useEditor, EditorContent, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import Link from "@tiptap/extension-link";
import { Bold, Italic, Heading2, Heading3, List, ListOrdered, Quote, Code, Link2, Undo2, Redo2, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

/** Notion-style rich text editor (Tiptap). Value is ProseMirror JSON. */
export function RichEditor({
  value, onChange, editable = true, placeholder = "Write…", minHeight = 120, className, toolbar = true, autoFocus,
}: {
  value: JSONContent | null | undefined;
  onChange?: (v: JSONContent) => void;
  editable?: boolean;
  placeholder?: string;
  minHeight?: number;
  className?: string;
  toolbar?: boolean;
  autoFocus?: boolean;
}) {
  const editor = useEditor({
    immediatelyRender: false,
    editable,
    autofocus: autoFocus ? "end" : false,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      Placeholder.configure({ placeholder }),
      Link.configure({ openOnClick: !editable, autolink: true, HTMLAttributes: { rel: "noopener noreferrer", target: "_blank" } }),
    ],
    content: value ?? "",
    // Plain JSON copy: server actions reject objects that carry class instances or prototypes.
    onUpdate: ({ editor }) => onChange?.(JSON.parse(JSON.stringify(editor.getJSON())) as JSONContent),
    editorProps: { attributes: { class: "tx-prose focus:outline-none", "aria-label": placeholder, role: "textbox", "aria-multiline": "true" } },
  });

  React.useEffect(() => {
    if (editor && editor.isEditable !== editable) editor.setEditable(editable, false);
  }, [editor, editable]);

  const btn = (label: string, icon: React.ReactNode, run: () => void, active?: boolean) => (
    <button
      type="button"
      onClick={run}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={cn("rounded p-1.5 text-fg-muted hover:bg-surface-hover hover:text-fg [&_svg]:size-4", active && "bg-brand-soft text-brand-soft-fg")}
    >
      {icon}
    </button>
  );

  return (
    <div className={cn("rounded-lg border border-border bg-surface", editable ? "focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/20" : "border-transparent bg-transparent", className)}>
      {editable && toolbar && editor && (
        <div className="flex flex-wrap items-center gap-0.5 border-b border-border px-1.5 py-1" role="toolbar" aria-label="Formatting">
          {btn("Bold", <Bold />, () => editor.chain().focus().toggleBold().run(), editor.isActive("bold"))}
          {btn("Italic", <Italic />, () => editor.chain().focus().toggleItalic().run(), editor.isActive("italic"))}
          {btn("Heading", <Heading2 />, () => editor.chain().focus().toggleHeading({ level: 2 }).run(), editor.isActive("heading", { level: 2 }))}
          {btn("Subheading", <Heading3 />, () => editor.chain().focus().toggleHeading({ level: 3 }).run(), editor.isActive("heading", { level: 3 }))}
          {btn("Bullet list", <List />, () => editor.chain().focus().toggleBulletList().run(), editor.isActive("bulletList"))}
          {btn("Numbered list", <ListOrdered />, () => editor.chain().focus().toggleOrderedList().run(), editor.isActive("orderedList"))}
          {btn("Quote", <Quote />, () => editor.chain().focus().toggleBlockquote().run(), editor.isActive("blockquote"))}
          {btn("Code", <Code />, () => editor.chain().focus().toggleCodeBlock().run(), editor.isActive("codeBlock"))}
          {btn("Divider", <Minus />, () => editor.chain().focus().setHorizontalRule().run())}
          {btn("Link", <Link2 />, () => {
            const prev = editor.getAttributes("link").href as string | undefined;
            const url = window.prompt("Link URL", prev ?? "https://");
            if (url === null) return;
            if (!url) editor.chain().focus().unsetLink().run();
            else if (/^https?:\/\//.test(url)) editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
          }, editor.isActive("link"))}
          <span className="mx-1 h-4 w-px bg-border" />
          {btn("Undo", <Undo2 />, () => editor.chain().focus().undo().run())}
          {btn("Redo", <Redo2 />, () => editor.chain().focus().redo().run())}
        </div>
      )}
      <EditorContent editor={editor} className={cn(editable ? "px-3 py-2.5" : "")} style={{ minHeight: editable ? minHeight : undefined }} />
    </div>
  );
}
