import type { Role } from "@prisma/client";
import { atLeast, type AccessMap } from "./modules";

/**
 * Who signs off technical items (decisions and API contracts). The matrix gives the Architect Edit on
 * Architecture, and the Architect is also its approver, so that role signs off as long as it can edit.
 */
export const canApproveTech = (ctx: { role: Role | null; access: AccessMap }) =>
  atLeast(ctx.access.ARCHITECTURE, "APPROVE") || (ctx.role === "ARCHITECT" && atLeast(ctx.access.ARCHITECTURE, "EDIT"));
