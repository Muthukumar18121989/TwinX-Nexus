import type { Tone } from "@/lib/status";

export const TYPE_LABEL: Record<string, string> = { FUNCTIONAL: "Functional", NON_FUNCTIONAL: "Non-functional", BUSINESS_RULE: "Business rule" };
export const PRIORITY_LABEL: Record<string, string> = { MUST: "Must have", SHOULD: "Should have", COULD: "Could have", WONT: "Won’t have" };
export const PRIORITY_TONE: Record<string, Tone> = { MUST: "danger", SHOULD: "warning", COULD: "info", WONT: "neutral" };
