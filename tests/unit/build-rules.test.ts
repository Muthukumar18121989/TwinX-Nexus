import { describe, expect, it } from "vitest";
import { CHECKLIST_KEYS, checklistPercent, moveBuild, parsePrUrl } from "../../src/features/build/rules";
import { isDrawioUrl } from "../../src/features/diagrams/drawio";

const all = Object.fromEntries(CHECKLIST_KEYS.map((k) => [k, true]));
const screen = { code: "X-SCR-001", buildStatus: "NOT_STARTED", designStatus: "APPROVED", checklist: null, blockers: null, startDate: null };

describe("moveBuild", () => {
  it("doesn't start before the design is approved", () => {
    expect(() => moveBuild({ ...screen, designStatus: "IN_REVIEW" }, "IN_PROGRESS")).toThrow(/isn't approved/);
    expect(moveBuild(screen, "IN_PROGRESS").startDate).toBeInstanceOf(Date);
  });
  it("needs the whole checklist and no blocker to be done", () => {
    const qa = { ...screen, buildStatus: "QA" };
    expect(() => moveBuild({ ...qa, checklist: { ...all, a11y: false } }, "DONE")).toThrow(/Accessibility check/);
    expect(() => moveBuild({ ...qa, checklist: all, blockers: "x" }, "DONE")).toThrow(/blocker/);
    expect(moveBuild({ ...qa, checklist: all }, "DONE")).toMatchObject({ buildStatus: "DONE", buildPercent: 100 });
  });
});
it("turns the checklist into a percentage", () => {
  expect([{}, { uiBuilt: true }, all].map(checklistPercent)).toEqual([0, 17, 100]);
});
it("only accepts GitHub pull request links", () => {
  expect(parsePrUrl("https://github.com/a/b.c/pull/12/files")).toEqual({ owner: "a", repo: "b.c", number: 12 });
  for (const bad of ["http://github.com/a/b/pull/1", "https://github.com.evil.io/a/b/pull/1", "https://github.com/../b/pull/1", "https://github.com/a/b/issues/1"]) expect(parsePrUrl(bad)).toBeNull();
});
it("only frames draw.io's own pages", () => {
  expect(isDrawioUrl("https://viewer.diagrams.net/?tags=1#R1")).toBe(true);
  for (const bad of ["http://viewer.diagrams.net/", "https://diagrams.net.evil.io/", "https://a@draw.io/", "javascript:alert(1)"]) expect(isDrawioUrl(bad)).toBe(false);
});
