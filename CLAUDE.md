# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Boardroom is a real-time collaborative whiteboard (live board sync, cursors, chat, WebRTC calls, session replay). Turborepo + pnpm 9 monorepo, Node 20+.

## Commands

Run from the repo root (PowerShell or bash):

```
pnpm install
pnpm services:up          # Postgres on :5544, Redis on :6390 (docker-compose.dev.yml)
pnpm db:deploy            # apply Prisma migrations; pnpm db:migrate to create a new one
pnpm dev                  # web :3005, http :3001, ws :8080
pnpm check-types          # tsc --noEmit across all packages
pnpm lint                 # web uses next lint --max-warnings 0
pnpm build
pnpm --filter web <script>   # target one package (names: web, http-backend, ws, @repo/db, @repo/common)
```

Tests: there is one end-to-end suite (`apps/ws/test/e2e.ts`, ~59 checks covering auth, permissions, sanitizing, rate limits, chat, signalling, recording, persistence). It hits the **running** servers and creates throwaway users/rooms in the configured DB, so start `pnpm dev` first:

```
pnpm --filter ws test:e2e     # env overrides: API_URL, WS_URL, WEB_ORIGIN
```

There is no per-test runner; checks are sequential `check(name, ok)` calls in that file.

Env files: copy each `.env.example` next to itself (`packages/db/.env`, `apps/http/.env`, `apps/ws/.env`, `apps/web/.env.local`). `JWT_SECRET` (≥32 chars) must be identical in http and ws. `WEB_ORIGIN` is an allow-list; requests/upgrades from other origins are rejected. `API_INTERNAL_URL` and `NEXT_PUBLIC_WS_URL` are read at web build time.

## Architecture

```
browser ──► Next.js (apps/web) ──/api/*──► Express (apps/http) ──► Postgres
   └──────── WebSocket (apps/ws) ◄── Redis pub/sub ──┘
```

- **apps/web** (Next 15 App Router, React 19, Tailwind 4, Fabric.js 6). `next.config.js` rewrites `/api/*` to the HTTP server so the session cookie is first-party (no CORS), and sets a strict CSP — new external origins (WS URL, TURN, CDNs) must be added to the CSP there. Routes live in `app/` (auth, dashboard, room/[id], replay); feature code is in top-level `components/{landing,room,replay}` and `lib/` (`roomSocket.ts` WS client, `boardOps.ts` Fabric ↔ wire ops, `useCall.ts` WebRTC mesh, `api.ts`). shadcn primitives are in `src/components/ui`. `/canva/:id` redirects to `/room/:id`.
- **apps/http** (Express 5, zod). Accounts, rooms, membership/roles, chat history, recordings (`src/routes/*`). Auth is an httpOnly SameSite=Lax cookie with an HS256 JWT; writes also require an allowed `Origin`. It issues **single-use 60s WebSocket tickets** stored in Redis — the browser never sends the JWT to ws.
- **apps/ws** (`ws` + Redis). Claims the ticket on upgrade, then handles board ops, cursors, presence, chat, call signalling and recording capture (`handlers.ts`, `recording.ts`). Horizontally scalable: every room message is published to Redis channel `cc:room:<id>` (`bus.ts`) and each instance delivers to its local sockets, using `except`/`to` envelope fields for targeting. Board state and recordings persist in Postgres (Kafka was removed).
- **packages/common** — the shared contract: zod message schemas, limits, roles, and the board element sanitizer (allow-list of Fabric types/properties + size cap). Any new message type or element property must be added here and is enforced on the server.
- **packages/db** — Prisma 6 schema/migrations; `postinstall` runs `prisma generate`.

Security model to preserve: every room action re-checks membership and role server-side (owner / editor / viewer; viewers can't draw, record or manage members); rate limits exist per IP/account on sign-in, per socket (token bucket), on chat, connections per user, and message size. Known accepted issues are listed in README's Security section.

## Deploy

Live: web on Vercel (root `apps/web`); API and WS run in one process as a single Render web service (`docker/Dockerfile.app` → `apps/ws/src/combined.ts`, which passes non-upgrade HTTP to the Express app and self-pings to avoid free-tier sleep; `.github/workflows/keep-awake.yml` wakes it), Postgres on Neon (`DATABASE_URL` pooled + `DIRECT_URL` for migrations, wired via `directUrl` in the Prisma schema), Redis on Upstash. Pushing to `main` redeploys all three. Any new build-time env var for the web app must be added to `env` in `turbo.json`, or Turborepo strips it on Vercel. `WEB_ORIGIN` on the Render service must match the Vercel URL. Secrets live in the gitignored `.env.prod`; `.env.prod.example` is tracked, so never put real values there.

Self-hosting alternative: `docker-compose.prod.yml` + `docker/Dockerfile.*`, behind an HTTPS reverse proxy for web:3000 and ws:8080.

## Theming

Light is the default; dark is opt-in (`cc-theme` in localStorage, applied before paint by an inline script in `app/layout.tsx`). Most UI is written with dark-first utilities (`text-white/60`, `bg-zinc-950`); light mode works by remapping Tailwind's `--color-white/black/zinc-*/gray-*` variables under `html.light` in `globals.css`, so new UI written the same way gets light mode for free. Board default ink (`#18181b` / `#fafafa`) is swapped at display time by `adaptInk` in `lib/boardOps.ts`.

`UPGRADE_PLAN.md` records the audit and the completed upgrade phases.
