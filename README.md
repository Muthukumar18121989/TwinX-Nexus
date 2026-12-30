# TwinX Nexus

Product development tracker for the TwinX product team: requirements → UX → build → test → release, organised by project with per-project roles.

## Stack
Next.js 15 (App Router) · TypeScript · Tailwind v4 · Radix/shadcn-style UI · TanStack Table · Prisma 6 + PostgreSQL (pgvector) · Auth.js v5

## Run locally
```bash
cp .env.example .env          # set DATABASE_URL and AUTH_SECRET
npm install
npx prisma migrate dev        # creates tables
npm run db:seed               # demo org, users and the "TwinX Platform" project
npm run dev
```
Sign in as `admin@twinx.dev` (or `ba@`, `po@`, `ux@`, `fe@`, `be@`, `architect@twinx.dev`) with password `TwinX!demo2026`.

## Checks
```bash
npm run typecheck && npm run lint
npm test                      # unit tests: OpenAPI import, build rules
npm run build && GITHUB_API_URL=http://127.0.0.1:4545 npm start &
npm run e2e                   # Playwright end-to-end checks (92 checks; needs a freshly seeded database). They stand in for GitHub on port 4545
```

## Where things live
- `src/server/rbac` — modules, levels, default matrix, `requirePageAccess` / `requireAccess`
- `src/server/db.ts` — `projectDb(projectId)` injects `projectId` into every query on project-owned models
- `src/server/audit.ts` — audit log with before/after diff
- `src/components/data-table` — the shared table (sort, filter, group, columns, inline edit, bulk, saved views, CSV/XLSX)
- `src/features/screens/service.ts` — the design workflow (wireframe → in design → in review → approved → handed off); a design is only editable before review
- `src/app/api/p/[projectKey]/screens` — preview upload; images are checked, stored with a thumbnail, and served only to people who can see the UX module
- `src/features/build` — the build tracker; `rules.ts` holds when a screen may start or be Done
- `src/features/apis` — API tracker, contract review and the OpenAPI / Swagger import (`openapi.ts`)
- `src/features/adrs`, `diagrams`, `registry` — architecture decisions, diagrams (Mermaid, images, draw.io links) and the four registers
- `src/server/rbac/tech.ts` — who signs off decisions and API contracts
- `src/server/github.ts` — reads pull request status; private repositories need a token under Admin > Integrations
- `prisma/seed/phase*.ts` — demo data added once to an existing database, never over real data
- `src/app/globals.css` — design tokens (light + dark); align with the TwinX Design System here

## Build phases
1. ✅ Auth, RBAC, admin, projects dashboard, workspace shell, design system
2. ✅ Requirements + document library
3. ✅ UX module: screens and developer handoff, user flows, sitemap, component library
4. ✅ Frontend build tracker, API and services tracker, architecture decisions, diagrams and registers
5. Sprints, Testing, Deployments, Overview pipeline
6. GitHub auto-import
7. AI Assistant (RAG + actions)
