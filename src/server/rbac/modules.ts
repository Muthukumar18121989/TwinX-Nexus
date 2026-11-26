import type { AccessLevel, Module, Role } from "@prisma/client";

export const ROLES: Role[] = ["BA", "PO", "UX", "FE", "BE", "ARCHITECT"];
export const MODULES: Module[] = [
  "REQUIREMENTS", "UX", "FRONTEND", "BACKEND", "ARCHITECTURE", "SPRINTS", "TESTING", "DEPLOYMENTS", "AI",
];
export const LEVELS: AccessLevel[] = ["NONE", "VIEW", "EDIT", "APPROVE"];

export const ROLE_LABEL: Record<Role, string> = {
  BA: "Business Analyst",
  PO: "Product Owner",
  UX: "UX Designer",
  FE: "Frontend Developer",
  BE: "Backend Developer",
  ARCHITECT: "Architect",
};
export const ROLE_SHORT: Record<Role, string> = {
  BA: "BA", PO: "PO", UX: "UX", FE: "FE", BE: "BE", ARCHITECT: "Architect",
};

export const MODULE_LABEL: Record<Module, string> = {
  REQUIREMENTS: "Requirements",
  UX: "UX",
  FRONTEND: "Frontend",
  BACKEND: "Backend",
  ARCHITECTURE: "Architecture",
  SPRINTS: "Sprints",
  TESTING: "Testing",
  DEPLOYMENTS: "Deployments",
  AI: "AI Assistant",
};

export const LEVEL_RANK: Record<AccessLevel, number> = { NONE: 0, VIEW: 1, EDIT: 2, APPROVE: 3 };

export function atLeast(have: AccessLevel | undefined, need: AccessLevel) {
  return LEVEL_RANK[have ?? "NONE"] >= LEVEL_RANK[need];
}

/** Seed matrix from the spec. Testing and Deployments share the spec's "Testing/Deploy" row. */
export const DEFAULT_MATRIX: Record<Module, Record<Role, AccessLevel>> = {
  REQUIREMENTS: { BA: "EDIT", PO: "APPROVE", UX: "VIEW", FE: "VIEW", BE: "VIEW", ARCHITECT: "VIEW" },
  UX: { BA: "VIEW", PO: "APPROVE", UX: "EDIT", FE: "VIEW", BE: "VIEW", ARCHITECT: "VIEW" },
  FRONTEND: { BA: "VIEW", PO: "VIEW", UX: "VIEW", FE: "EDIT", BE: "VIEW", ARCHITECT: "VIEW" },
  BACKEND: { BA: "VIEW", PO: "VIEW", UX: "NONE", FE: "VIEW", BE: "EDIT", ARCHITECT: "VIEW" },
  ARCHITECTURE: { BA: "VIEW", PO: "VIEW", UX: "VIEW", FE: "VIEW", BE: "VIEW", ARCHITECT: "EDIT" },
  SPRINTS: { BA: "VIEW", PO: "EDIT", UX: "VIEW", FE: "EDIT", BE: "EDIT", ARCHITECT: "VIEW" },
  TESTING: { BA: "VIEW", PO: "VIEW", UX: "VIEW", FE: "EDIT", BE: "EDIT", ARCHITECT: "APPROVE" },
  DEPLOYMENTS: { BA: "VIEW", PO: "VIEW", UX: "VIEW", FE: "EDIT", BE: "EDIT", ARCHITECT: "APPROVE" },
  AI: { BA: "VIEW", PO: "VIEW", UX: "VIEW", FE: "VIEW", BE: "VIEW", ARCHITECT: "VIEW" },
};

export type AccessMap = Record<Module, AccessLevel>;

export const FULL_ACCESS: AccessMap = Object.fromEntries(MODULES.map((m) => [m, "APPROVE"])) as AccessMap;
export const NO_ACCESS: AccessMap = Object.fromEntries(MODULES.map((m) => [m, "NONE"])) as AccessMap;

/** Merge: org defaults, then project overrides, falling back to DEFAULT_MATRIX. */
export function buildMatrix(
  rows: { projectId: string | null; role: Role; module: Module; level: AccessLevel }[],
): Record<Role, AccessMap> {
  const out = {} as Record<Role, AccessMap>;
  for (const role of ROLES) {
    out[role] = {} as AccessMap;
    for (const m of MODULES) out[role][m] = DEFAULT_MATRIX[m][role];
  }
  for (const r of rows.filter((r) => r.projectId === null)) out[r.role][r.module] = r.level;
  for (const r of rows.filter((r) => r.projectId !== null)) out[r.role][r.module] = r.level;
  return out;
}
