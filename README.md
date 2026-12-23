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
npm run typecheck
npm run build && npm start &
npm run e2e                   # Playwright end-to-end checks (65 checks; needs a freshly seeded database)
```

## Where things live
- `src/server/rbac` — modules, levels, default matrix, `requirePageAccess` / `requireAccess`
- `src/server/db.ts` — `projectDb(projectId)` injects `projectId` into every query on project-owned models
- `src/server/audit.ts` — audit log with before/after diff
- `src/components/data-table` — the shared table (sort, filter, group, columns, inline edit, bulk, saved views, CSV/XLSX)
- `src/features/screens/service.ts` — the design workflow (wireframe → in design → in review → approved → handed off); a design is only editable before review
- `src/app/api/p/[projectKey]/screens` — preview upload; images are checked, stored with a thumbnail, and served only to people who can see the UX module
- `prisma/seed/phase*.ts` — demo data added once to an existing database, never over real data
- `src/app/globals.css` — design tokens (light + dark); align with the TwinX Design System here

## Build phases
1. ✅ Auth, RBAC, admin, projects dashboard, workspace shell, design system
2. ✅ Requirements + document library
3. ✅ UX module: screens and developer handoff, user flows, sitemap, component library
4. Frontend / Backend / Architecture
5. Sprints, Testing, Deployments, Overview pipeline
6. GitHub auto-import
7. AI Assistant (RAG + actions)
