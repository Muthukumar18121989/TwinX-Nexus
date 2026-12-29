export const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type Method = (typeof METHODS)[number];
export const ENVIRONMENTS = ["DEV", "QA", "UAT", "PROD"] as const;
export const ENV_LABEL: Record<string, string> = { DEV: "Dev", QA: "QA", UAT: "UAT", PROD: "Prod" };
export const TEST_RESULTS = ["NOT_RUN", "PASS", "FAIL", "BLOCKED"] as const;
export const SERVICE_KINDS = ["SERVICE", "DATABASE", "QUEUE", "CACHE", "STORAGE"] as const;
export const SERVICE_KIND_LABEL: Record<string, string> = { SERVICE: "Service", DATABASE: "Database", QUEUE: "Queue", CACHE: "Cache", STORAGE: "Storage" };
export const SERVICE_STATUSES = ["PLANNED", "ACTIVE", "DEGRADED", "DOWN", "RETIRED"] as const;
