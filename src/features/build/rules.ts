// Rules shared by the build tracker's server actions, UI and unit tests. No server imports here.
export const BUILD_STATUSES = ["NOT_STARTED", "IN_PROGRESS", "CODE_REVIEW", "QA", "DONE"] as const;
export type BuildState = (typeof BUILD_STATUSES)[number];

export const CHECKLIST = [
  ["uiBuilt", "UI built"], ["responsive", "Responsive"], ["apiIntegrated", "API integrated"],
  ["unitTests", "Unit tests"], ["a11y", "Accessibility check"], ["designQa", "Design QA passed"],
] as const;
export type ChecklistKey = (typeof CHECKLIST)[number][0];
export type Checklist = Partial<Record<ChecklistKey, boolean>>;
export const CHECKLIST_KEYS = CHECKLIST.map(([k]) => k) as [ChecklistKey, ...ChecklistKey[]];

export const checkedCount = (c: Checklist | null | undefined) => CHECKLIST.filter(([k]) => c?.[k]).length;
export const checklistPercent = (c: Checklist) => Math.round((checkedCount(c) / CHECKLIST.length) * 100);
export const isDesignReady = (designStatus: string) => designStatus === "APPROVED" || designStatus === "HANDED_OFF";

/** What changes when a build moves to `to`. Throws with the reason when it can't. */
export function moveBuild(
  s: { code: string; buildStatus: string; designStatus: string; checklist: Checklist | null; blockers: string | null; startDate: Date | null },
  to: BuildState,
): { buildStatus: BuildState; buildPercent?: number; startDate?: Date } {
  if (s.buildStatus === "NOT_STARTED" && to !== "NOT_STARTED" && !isDesignReady(s.designStatus))
    throw new Error(`${s.code}'s design isn't approved yet, so the build can't start.`);
  if (to === "DONE") {
    if (s.blockers) throw new Error(`${s.code} still has a blocker. Clear it first.`);
    const missing = CHECKLIST.filter(([k]) => !s.checklist?.[k]).map(([, label]) => label);
    if (missing.length) throw new Error(`Finish the checklist on ${s.code} first: ${missing.join(", ")}.`);
  }
  return { buildStatus: to, ...(to === "DONE" && { buildPercent: 100 }), ...(to !== "NOT_STARTED" && !s.startDate && { startDate: new Date() }) };
}

export function parsePrUrl(url: string) {
  const m = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)(?:[/?#].*)?$/.exec(url.trim());
  return m && !/^\.+$/.test(m[1]) && !/^\.+$/.test(m[2]) ? { owner: m[1], repo: m[2], number: Number(m[3]) } : null;
}

export const isHttpUrl = (v: string) => { try { return ["http:", "https:"].includes(new URL(v).protocol); } catch { return false; } };
