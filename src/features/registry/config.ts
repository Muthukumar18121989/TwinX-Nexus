// The four architecture registers share one table (TechItem). This is what differs between them.
export type RegistryField = { key: string; label: string; placeholder?: string; type?: "text" | "url" | "long" | "select"; options?: string[]; size?: number; column?: boolean };
export type Registry = {
  slug: string; category: string; title: string; singular: string; name: string; namePlaceholder: string; empty: string; prefix: string; statuses: string[]; fields: RegistryField[];
};
const SERVICE = ["PLANNED", "ACTIVE", "DEGRADED", "DOWN", "RETIRED"];

export const REGISTRIES: Registry[] = [
  {
    slug: "stack", category: "STACK", title: "Tech stack", singular: "Technology", name: "Technology", namePlaceholder: "PostgreSQL", empty: "List the languages, frameworks and tools the product is built on, and which ones are on their way in or out.",
    prefix: "TECH", statuses: ["PROPOSED", "TRIAL", "ADOPTED", "RETIRING"],
    fields: [
      { key: "layer", label: "Layer", type: "select", options: ["Frontend", "Backend", "Data", "Infrastructure", "Tooling"], size: 130 }, { key: "version", label: "Version", placeholder: "16", size: 100 },
      { key: "purpose", label: "Used for", type: "long", placeholder: "What it does for us, and why it was chosen", size: 360 }, { key: "link", label: "Documentation", type: "url", placeholder: "https://…", column: false },
    ],
  },
  {
    slug: "environments", category: "ENVIRONMENT", title: "Environments", singular: "Environment", name: "Environment", namePlaceholder: "UAT, Frankfurt", empty: "List where the product runs, from development to production.",
    prefix: "SVC", statuses: SERVICE,
    fields: [
      { key: "stage", label: "Stage", type: "select", options: ["Dev", "QA", "UAT", "Prod"], size: 100 }, { key: "url", label: "Link", type: "url", placeholder: "https://uat.example.com", size: 230 },
      { key: "hosting", label: "Hosting", placeholder: "Kubernetes, eu-central-1", size: 210 }, { key: "notes", label: "Notes", type: "long", placeholder: "Who can use it, what data it holds, how it’s deployed", size: 320 },
    ],
  },
  {
    slug: "integrations", category: "INTEGRATION", title: "Integrations", singular: "Integration", name: "System", namePlaceholder: "SAP Plant Maintenance", empty: "List the systems the product talks to, how, and who looks after each connection.",
    prefix: "SVC", statuses: SERVICE,
    fields: [
      { key: "direction", label: "Direction", type: "select", options: ["Inbound", "Outbound", "Both ways"], size: 120 }, { key: "protocol", label: "Connects by", placeholder: "REST, OPC UA, MQTT, webhook", size: 150 },
      { key: "auth", label: "Signs in with", placeholder: "OAuth client (never paste the secret itself)", size: 170 }, { key: "purpose", label: "Used for", type: "long", size: 300 }, { key: "link", label: "Documentation", type: "url", placeholder: "https://…", column: false },
    ],
  },
  {
    slug: "nfrs", category: "NFR", title: "Quality targets", singular: "Quality target", name: "Requirement", namePlaceholder: "Dashboard loads quickly", empty: "Set the non-functional requirements: how fast, how secure and how scalable the product has to be, and whether it is.",
    prefix: "NFR", statuses: ["UNMEASURED", "MET", "AT_RISK", "MISSED"],
    fields: [
      { key: "area", label: "Area", type: "select", options: ["Performance", "Security", "Scalability", "Reliability", "Accessibility", "Compliance"], size: 130 }, { key: "target", label: "Target", placeholder: "p95 under 2 s", size: 210 },
      { key: "current", label: "Now", placeholder: "p95 1.6 s", size: 170 }, { key: "measure", label: "How it’s measured", type: "long", placeholder: "Tool, test or report, and how often", size: 300 },
    ],
  },
];
export const registryBySlug = (slug: string) => REGISTRIES.find((r) => r.slug === slug);
export const registryByCategory = (category: string) => REGISTRIES.find((r) => r.category === category);
