/** Plain text of a Tiptap/ProseMirror JSON document (for search, AI and previews). */
export function richTextToPlain(doc: unknown): string {
  const out: string[] = [];
  const walk = (n: unknown) => {
    if (!n || typeof n !== "object") return;
    const node = n as { type?: string; text?: string; content?: unknown[] };
    if (node.type === "text" && node.text) out.push(node.text);
    node.content?.forEach(walk);
    if (node.type && ["paragraph", "heading", "listItem", "blockquote", "codeBlock"].includes(node.type)) out.push("\n");
  };
  walk(doc);
  return out.join("").replace(/\n{3,}/g, "\n\n").trim();
}

export function plainToRichText(text: string) {
  return {
    type: "doc",
    content: text.split(/\n{2,}/).map((p) => ({ type: "paragraph", content: p.trim() ? [{ type: "text", text: p.trim() }] : [] })),
  };
}
