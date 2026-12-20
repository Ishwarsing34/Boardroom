# CanvasCraft: audit and upgrade plan

> **Status (21 Dec 2026): all phases done.** Every item below is implemented and committed locally (nothing pushed).
> Checks: the e2e suite (59 checks) passes, type checks and lint are clean, and the production `next build` succeeds.
> Browser-tested: landing (desktop and mobile), sign-up, dashboard, drawing, two-user live sync, chat, members and roles, recording and replay, and the call panel's no-camera fallback.
> Not browser-tested: a real two-person video call with camera and microphone (the browser pane blocks devices); the signalling is covered by the e2e suite.
> Security passes 1 and 2 are summarised in the README's Security section.


_Written 2026-12-21, from a full read of the codebase, before any changes._

## 1. What exists today

| Part | Stack | State |
|---|---|---|
| `apps/web` | Next.js 15 (App Router), React 19, Tailwind 4, shadcn/ui, Framer Motion 12, Fabric.js 6, axios | Landing page, auth page, dashboard (create/join/list rooms), canvas room, replay ("streaming") page |
| `apps/http` | Express 4, bcrypt, jsonwebtoken, Prisma | `/signup`, `/signin`, `/createroom`, `/getrooms` |
| `apps/ws` | `ws`, Redis pub/sub, KafkaJS | Room join, shape broadcast (admin only), record events to Kafka, replay from Kafka |
| `packages/db` | Prisma + PostgreSQL | `User`, `Room` only |
| Infra | Turborepo + pnpm, Docker Compose (http, ws, redis, zookeeper, kafka) | No Postgres service, no web service, no `.env` examples, not a git repo |

## 2. What is missing or broken

**Features the landing page promises but don't exist**
- Chat: not implemented anywhere.
- Video calls: not implemented anywhere.
- Live cursors: advertised, not implemented.
- Real collaboration: only the room owner can draw; everyone else watches.
- Nav links (Features, Pricing, Docs) do nothing; page title is still "Create Next App"; no logout.

**Canvas bugs**
- Board state is never saved: anyone joining late sees an empty canvas, and a refresh wipes it.
- The pencil tool adds a new `path:created` listener every time it's toggled and reuses one id for every stroke, so strokes get sent several times and erasing one stroke can remove others on peers.
- Shapes always spawn at fixed coordinates; no colour, stroke width, select/pan/zoom, undo/redo, clear, or export.
- WebSocket URL is hard-coded to `ws://localhost:8080`.
- Two tabs for the same user: the second tab never gets messages (user list is keyed by user id, keeps the first socket).
- Disconnected users are never removed from memory; Kafka replay consumers are never closed.

**Replay bugs**
- Replay page reads `data.data.data` (triple nesting); pause/resume restarts from the beginning; "stop recording" sends nothing to the server.

**Build and run**
- `http` and `ws` "dev" scripts are really build-and-run; no watch mode, no `build` script, so `turbo build` skips them. The `build:http` filter targets `http`, but the package is named `http-backend`.
- Compose doesn't pass `Secret` (JWT key) or `DATABASE_URL` to the ws service, and has no Postgres.

## 3. Security findings (first pass)

Severity is for a public deployment.

| # | Severity | Finding |
|---|---|---|
| S1 | Critical | **One bad token crashes the WS server.** `jwt.verify` throws on an invalid token inside an async connection handler with no try/catch → unhandled rejection → Node exits. |
| S2 | Critical | **One malformed message crashes the WS server.** `JSON.parse` and `data.roomid.toString()` in `handlesocket` aren't guarded. |
| S3 | Critical | **Signing up with an existing email crashes the HTTP server.** Prisma throws on the unique constraint, Express 4 doesn't catch async errors. The input check (`!username && !email && password`) is also inverted, so missing fields hang the request or crash. |
| S4 | High | **Cross-room write.** `isAdmin` is set once, on a user's first join. An owner of room A who joins room B keeps `isAdmin=true`, and the server publishes to whatever `roomid` the message names, without checking membership. |
| S5 | High | **Anyone can inject into any room's recording.** Any logged-in user sending `recording: true` writes to a Kafka topic named by their `roomid`, and can create unlimited topics. Anyone can replay any room. |
| S6 | High | **All rooms are public.** `/getrooms` needs no auth and returns every room id, so anyone can join any room. |
| S7 | Medium | Tokens never expire; JWT secret isn't checked at startup; no rate limiting on sign-in (brute force) or sign-up; no password rules or input validation. |
| S8 | Medium | Clients apply any property a peer sends (`obj.set(key, value)` for every key) and build Fabric objects from untrusted JSON. |
| S9 | Medium | No WS message size limit (default 100 MB) or per-connection rate limit → memory DoS. |
| S10 | Medium | CORS `*`; token in `localStorage` (stolen by any XSS) and in the WS query string (ends up in logs). |
| S11 | Medium | Compose publishes Redis (6379) and Kafka (9092) on the host with no auth. |
| S12 | Low | No security headers (CSP, etc.) on Next or Express; verbose `console.log` of user data. |

## 4. Proposed plan

### Phase 0: Foundation (do first)
- `git init` and commit the current code, so every step below can be checked and undone.
- Add `.env.example` files, a `docker-compose.dev.yml` with Postgres + Redis (Kafka optional), real `dev`/`build` scripts with watch mode, configurable API/WS URLs.
- Install, run migrations, and confirm the existing app boots end to end.

### Phase 1: Fix and harden the backend
- Fix S1–S6 and S9: guarded parsing, a zod schema per message type, size and rate limits, room-membership checks on every message, per-room roles (owner / editor / viewer) checked server-side.
- Express: async error handler, zod validation, helmet, `express-rate-limit`, strict CORS from env, token expiry, startup check for required env vars, Prisma error mapping (409 on duplicate email).
- Clean up sockets and Kafka consumers on disconnect; support several tabs per user.

### Phase 2: Make collaboration real
- **Persistence:** new `Element` table (or a JSON snapshot per room) so boards load on join and survive refresh.
- **Everyone can draw** (subject to role), with element-level sync (add / update / delete) and last-write-wins by timestamp.
- **Live cursors and presence:** names, colours, avatar stack of who's in the room.
- **Canvas tools:** select, pan/zoom, freehand with colour and width, shape placed where you click, line/arrow by drag, text, eraser, undo/redo, clear, export PNG.
- **Room management:** private rooms with share links/invite codes, rename/delete, "my rooms" vs "shared with me".

### Phase 3: Chat and video
- **Chat:** room chat panel over the existing WebSocket, stored in a new `Message` table, with history on join, typing indicator, unread badge.
- **Video/audio calls:** WebRTC, using the WebSocket for signalling. A mesh (everyone connects to everyone) is fine for up to about 4–6 people. Mute/camera toggles, screen share, draggable video tiles over the canvas. Uses free public STUN servers; production behind strict NATs would also need a TURN server (e.g. coturn), which I'd document rather than run.

### Phase 4: Replay
- Keep Kafka as an option, but default to storing recorded events in Postgres so the app runs without Zookeeper/Kafka. Replay with a real timeline: play, pause, resume, seek, speed.

### Phase 5: Awwwards-style redesign
- **New hero:** a full-screen React Three Fiber scene in place of the current mock browser window. The idea: an infinite 3D canvas where glowing brush strokes draw themselves and several "cursors" (collaborators) move between them, reacting to the mouse, with post-processing bloom in the existing yellow/black palette.
- **Motion:** Framer Motion for UI and page transitions, GSAP ScrollTrigger + Lenis for scroll storytelling (features revealed as you scroll, pinned sections), Shery.js for the magnetic buttons, mouse follower and image hover effects.
- Restyle auth, dashboard and room UI to match (glass toolbars, motion on panels).
- Performance: lazy-load the 3D scene, respect `prefers-reduced-motion`, fallback for low-end devices and mobile.

### Phase 6: Security iterations and finish
- **Security pass 1** after Phase 3: re-audit the code and actively attack the running app (malformed and oversized WS messages, cross-room writes, forged tokens, brute force, XSS via chat/text, IDOR on room APIs).
- **Security pass 2** at the end: same again, plus dependency audit (`pnpm audit`) and headers/CSP check.
- Type-check, lint, production build, a smoke test of every flow in the browser, updated README with setup steps.

## 5. Open questions
1. "sherry.js": I read this as **Shery.js** (the Sheryians library: magnet, mouse follower, image effects). Correct?
2. Kafka: keep it as the default for replay, or make Postgres the default and Kafka optional (simpler to run)?
3. Drawing permissions: should everyone in a room draw by default, or only the owner unless they grant access?
4. OK to `git init` and commit as I go (local only, nothing pushed)?
