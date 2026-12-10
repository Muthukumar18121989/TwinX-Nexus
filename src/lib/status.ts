import {
  Circle, CircleDashed, CircleDot, CircleCheck, CircleX, CircleAlert, Clock, Eye, PenTool, Send, Archive, Rocket,
  Loader, Ban, GitPullRequest, type LucideIcon,
} from "lucide-react";

export type Tone = "neutral" | "brand" | "info" | "success" | "warning" | "danger";
export type StatusDef = { label: string; tone: Tone; icon: LucideIcon };

/** One map for every status chip in the app, so colour + icon stay consistent. */
export const STATUS: Record<string, StatusDef> = {
  // Approval workflow
  DRAFT: { label: "Draft", tone: "neutral", icon: CircleDashed },
  IN_REVIEW: { label: "In review", tone: "warning", icon: Eye },
  APPROVED: { label: "Approved", tone: "success", icon: CircleCheck },
  CHANGES_REQUESTED: { label: "Changes requested", tone: "danger", icon: CircleAlert },
  // Design
  WIREFRAME: { label: "Wireframe", tone: "neutral", icon: CircleDashed },
  IN_DESIGN: { label: "In design", tone: "brand", icon: PenTool },
  HANDED_OFF: { label: "Handed off", tone: "success", icon: Send },
  // Build
  NOT_STARTED: { label: "Not started", tone: "neutral", icon: Circle },
  IN_PROGRESS: { label: "In progress", tone: "info", icon: CircleDot },
  CODE_REVIEW: { label: "Code review", tone: "brand", icon: GitPullRequest },
  QA: { label: "QA", tone: "warning", icon: Eye },
  DONE: { label: "Done", tone: "success", icon: CircleCheck },
  TODO: { label: "To do", tone: "neutral", icon: Circle },
  BLOCKED: { label: "Blocked", tone: "danger", icon: Ban },
  // Phases
  DISCOVERY: { label: "Discovery", tone: "neutral", icon: CircleDashed },
  REQUIREMENTS: { label: "Requirements", tone: "info", icon: CircleDot },
  DESIGN: { label: "Design", tone: "brand", icon: PenTool },
  DEVELOPMENT: { label: "Development", tone: "info", icon: Loader },
  TESTING: { label: "Testing", tone: "warning", icon: Eye },
  RELEASE: { label: "Release", tone: "brand", icon: Rocket },
  LIVE: { label: "Live", tone: "success", icon: CircleCheck },
  // Sprints
  PLANNED: { label: "Planned", tone: "neutral", icon: Clock },
  ACTIVE: { label: "Active", tone: "info", icon: CircleDot },
  COMPLETED: { label: "Completed", tone: "success", icon: CircleCheck },
  // Defects
  OPEN: { label: "Open", tone: "danger", icon: CircleDot },
  REOPENED: { label: "Reopened", tone: "danger", icon: CircleAlert },
  FIXED: { label: "Fixed", tone: "info", icon: CircleCheck },
  VERIFIED: { label: "Verified", tone: "success", icon: CircleCheck },
  CLOSED: { label: "Closed", tone: "neutral", icon: Archive },
  // Tests / deploys
  NOT_RUN: { label: "Not run", tone: "neutral", icon: Circle },
  PASS: { label: "Pass", tone: "success", icon: CircleCheck },
  FAIL: { label: "Fail", tone: "danger", icon: CircleX },
  SUCCESS: { label: "Success", tone: "success", icon: CircleCheck },
  FAILED: { label: "Failed", tone: "danger", icon: CircleX },
  ROLLED_BACK: { label: "Rolled back", tone: "warning", icon: CircleAlert },
  // Misc
  ACTIVE_USER: { label: "Active", tone: "success", icon: CircleCheck },
  INACTIVE_USER: { label: "Deactivated", tone: "neutral", icon: Ban },
  INVITED: { label: "Invited", tone: "warning", icon: Send },
  ARCHIVED: { label: "Archived", tone: "neutral", icon: Archive },
};

export const TONE_CLASS: Record<Tone, string> = {
  neutral: "bg-neutral-soft text-fg-muted",
  brand: "bg-brand-soft text-brand-soft-fg",
  info: "bg-info-soft text-info",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
};
