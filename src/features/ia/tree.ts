export const IA_STATUSES = ["PLANNED", "IN_PROGRESS", "DONE"] as const;

export type IARow = { id: string; parentId: string | null; label: string; order: number; status: string; screenId: string | null };
export type IAFlat = IARow & { level: number; path: string; parentLabel: string; childIds: string[]; index: number; siblings: string[] };

/** Depth-first list of the tree, in display order. */
export function flatten(rows: IARow[]): IAFlat[] {
  const kids = new Map<string | null, IARow[]>();
  for (const r of rows) kids.set(r.parentId, [...(kids.get(r.parentId) ?? []), r]);
  for (const list of kids.values()) list.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  const out: IAFlat[] = [];
  const walk = (parentId: string | null, level: number, path: string, parentLabel: string) => {
    const list = kids.get(parentId) ?? [];
    const siblings = list.map((x) => x.id);
    list.forEach((r, index) => {
      out.push({ ...r, level, path: path + r.label, parentLabel, childIds: (kids.get(r.id) ?? []).map((k) => k.id), index, siblings });
      walk(r.id, level + 1, `${path}${r.label} / `, r.label);
    });
  };
  walk(null, 1, "", "");
  return out;
}

/** The same move the server makes, for an instant update on screen. */
export function applyMove(rows: IARow[], id: string, parentId: string | null, index: number): IARow[] {
  const siblings = rows.filter((r) => r.parentId === parentId && r.id !== id).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)).map((r) => r.id);
  siblings.splice(index, 0, id);
  return rows.map((r) => (r.id === id ? { ...r, parentId, order: siblings.indexOf(id) } : siblings.includes(r.id) ? { ...r, order: siblings.indexOf(r.id) } : r));
}

export function isInside(rows: IARow[], id: string, ancestor: string): boolean {
  const by = new Map(rows.map((r) => [r.id, r]));
  for (let a: string | null = id; a; a = by.get(a)?.parentId ?? null) if (a === ancestor) return true;
  return false;
}
