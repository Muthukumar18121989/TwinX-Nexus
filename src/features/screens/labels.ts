export const DESIGN_STATUSES = ["WIREFRAME", "IN_DESIGN", "IN_REVIEW", "APPROVED", "HANDED_OFF"] as const;
export const COMPONENT_STATES = ["default", "hover", "focus", "disabled", "error", "loading", "empty"] as const;
export const COMPONENT_TYPES = ["Action", "Input", "Navigation", "Data display", "Feedback", "Overlay", "Layout", "Media"] as const;
export const BREAKPOINTS = [["desktop", "Desktop"], ["tablet", "Tablet"], ["mobile", "Mobile"]] as const;

/** The design (preview, components, hotspots, notes) can only change before review. */
export const isEditableStatus = (status: string) => status === "WIREFRAME" || status === "IN_DESIGN";
