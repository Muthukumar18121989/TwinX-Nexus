import type { JSONContent } from "@tiptap/react";

type Section = [heading: string, hint: string, bullets?: string[]];

const doc = (intro: string, sections: Section[]): JSONContent => ({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", marks: [{ type: "italic" }], text: intro }] },
    ...sections.flatMap(([h, hint, bullets]) => [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: h }] },
      { type: "paragraph", content: [{ type: "text", text: hint }] },
      ...(bullets ? [{ type: "bulletList", content: bullets.map((b) => ({ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: b }] }] })) }] : []),
    ]),
  ],
});

export const TEMPLATES: Record<string, { label: string; description: string; content: () => JSONContent }> = {
  PRD: {
    label: "Product requirements (PRD)",
    description: "Problem, goals, users, scope, requirements and success metrics for a product or release.",
    content: () => doc("Replace the prompts below. Keep it short: link out to designs and specs instead of copying them.", [
      ["Problem", "What problem are we solving, for whom, and how do we know it's real?"],
      ["Goals and non-goals", "What does success look like? What are we deliberately not doing?", ["Goal:", "Non-goal:"]],
      ["Users and scenarios", "Who uses this and in which situations?"],
      ["Scope", "What's in this release, and what's later?"],
      ["Requirements", "List the requirements. Each one becomes a row in the register (TWX-REQ-…).", ["The system shall …"]],
      ["Success metrics", "How will we measure it after launch?"],
      ["Risks and open questions", "What could go wrong? What do we still need to decide?"],
    ]),
  },
  BRD: {
    label: "Business requirements (BRD)",
    description: "Business context, objectives, stakeholders, processes and business rules.",
    content: () => doc("Capture the business view. Product and technical detail belongs in the PRD and specs.", [
      ["Business context", "Background and why this matters to the business now."],
      ["Objectives", "Measurable business outcomes.", ["Objective:"]],
      ["Stakeholders", "Who sponsors, approves, and is affected?"],
      ["Current and future process", "How it works today, and how it should work."],
      ["Business rules", "Rules the solution must follow.", ["Rule:"]],
      ["Constraints and assumptions", "Budget, timeline, regulatory and other constraints."],
    ]),
  },
  FEATURE_BRIEF: {
    label: "Feature brief",
    description: "A one-page brief for a single feature: the why, the what and how we'll know it worked.",
    content: () => doc("One page. If it needs more, it's probably a PRD.", [
      ["Why", "The user problem and the evidence for it."],
      ["What", "The proposed feature in a few sentences. Link the designs."],
      ["User stories", "As a … I want … so that …", ["As a"]],
      ["Acceptance criteria", "Given … when … then …", ["Given"]],
      ["Measure", "The signal that tells us it worked."],
    ]),
  },
  BLANK: { label: "Blank", description: "Start from an empty page.", content: () => ({ type: "doc", content: [{ type: "paragraph" }] }) },
};
