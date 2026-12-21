<p align="center"><img src="apps/web/public/logo.svg" width="96" alt="Boardroom logo"></p>

<h1 align="center">Boardroom</h1>

A real-time collaborative whiteboard. Create a board, share the link, and draw together with live cursors, chat in the room, jump on a video call with screen share, and replay any recorded session stroke by stroke.

## Features

- **Live board.** Pen, rectangle, ellipse, line, arrow, text and eraser on an infinite canvas with pan, zoom, undo/redo and PNG export. Every change syncs to everyone in the room and is saved in Postgres.
- **Owner-controlled access.** Anyone with the link joins as a viewer. The owner promotes people to editor, demotes or removes them from the Members dialog, and the change applies instantly over the live connection.
- **Presence.** Named, coloured live cursors and avatars of who is in the room.
- **Room chat.** Persistent history with paging, typing indicators and unread badges.
- **Video calls.** WebRTC mesh calls (best for about 4–6 people) with mute, camera and screen share. Signalling runs over the existing WebSocket.
- **Session replay.** The owner records a session; the replay player has a timeline with event ticks, play/pause, speed control and keyboard seeking.
- **Landing page.** React Three Fiber hero with self-drawing ink strokes, a GSAP ScrollTrigger story, Lenis smooth scroll, Framer Motion reveals and Shery.js mouse follower and magnetic buttons. It respects reduced motion and falls back when WebGL is missing.

## Architecture

```
browser ──► Next.js (apps/web, :3005) ──/api/*──► Express API (apps/http, :3001) ──► Postgres
   │                                                       │
   └──────────── WebSocket (apps/ws, :8080) ◄── Redis pub/sub ──┘
```

| Piece | Stack | Role |
|---|---|---|
| `apps/web` | Next.js 15, React 19, Tailwind 4, Fabric.js 6, Framer Motion, R3F/Three.js, GSAP, Lenis, Shery.js | UI. Proxies `/api/*` to the API so the session cookie is first-party. |
| `apps/http` | Express 5, zod, bcrypt, jsonwebtoken, helmet | Accounts, rooms, members and roles, chat history, recordings. Issues single-use WebSocket tickets. |
| `apps/ws` | `ws`, Redis | Board sync, cursors, presence, chat, call signalling, recording capture. Any number of instances can run behind a load balancer; Redis fans messages out between them. |
| `packages/db` | Prisma 6, Postgres 16 | Schema and migrations. |
| `packages/common` | zod | Message schemas, limits, roles and the element sanitizer, shared by all three apps. |

Kafka was removed: recordings are stored directly in Postgres.

## Run it locally

Needs Node 20+, pnpm 9 and Docker.

1. Install dependencies.

   ```powershell
   pnpm install
   ```

2. Start Postgres (port 5544) and Redis (port 6390).

   ```powershell
   pnpm services:up
   ```

3. Create the env files. Copy each `.env.example` next to it, and put the same long random `JWT_SECRET` in both server files.

   | Copy | To |
   |---|---|
   | `packages/db/.env.example` | `packages/db/.env` |
   | `apps/http/.env.example` | `apps/http/.env` |
   | `apps/ws/.env.example` | `apps/ws/.env` |
   | `apps/web/.env.example` | `apps/web/.env.local` |

   Generate a secret with:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```

4. Apply the database migrations.

   ```powershell
   pnpm db:deploy
   ```

5. Start everything.

   ```powershell
   pnpm dev
   ```

   Open http://localhost:3005.

### Environment variables

| Variable | Used by | Notes |
|---|---|---|
| `DATABASE_URL` | db, http, ws | Postgres connection string. |
| `JWT_SECRET` | http, ws | At least 32 characters; must be identical in both. |
| `REDIS_URL` | http, ws | Pub/sub, presence and single-use tickets. |
| `WEB_ORIGIN` | http, ws | Comma-separated allowed browser origins. Requests and WebSocket upgrades from other origins are rejected. |
| `PORT` | http, ws | 3001 and 8080 by default. |
| `COOKIE_SECURE` | http | Defaults to `true` when `NODE_ENV=production`. |
| `TRUST_PROXY` | http | Reverse proxies in front of Next.js (Next itself does not count). Default 1. |
| `API_INTERNAL_URL` | web | Where Next proxies `/api/*`. Read at build time. |
| `NEXT_PUBLIC_WS_URL` | web | WebSocket URL as the browser sees it (`wss://` in production). Read at build time. |
| `NEXT_PUBLIC_TURN_URL`, `_USERNAME`, `_CREDENTIAL` | web | Optional TURN relay. Without one, calls use public STUN and fail on some strict corporate or mobile networks. |

## Tests

The end-to-end suite drives the real API and WebSocket server (59 checks: auth, permissions, sanitizing, rate limits, chat, signalling, recording, persistence). Start the servers first, then run:

```powershell
pnpm --filter ws test:e2e
```

## Deploy

`docker-compose.prod.yml` runs Postgres, Redis, a one-off migration job, the API, the WebSocket server and the web app.

1. Copy `.env.prod.example` to `.env.prod` and fill it in.
2. Build and start the stack:

   ```powershell
   docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build
   ```

3. Put an HTTPS reverse proxy (Caddy, nginx or a cloud load balancer) in front of `web:3000` and `ws:8080`. Browsers only allow camera and microphone on HTTPS. The proxy should also send HSTS and append the client address to `X-Forwarded-For`.

## Security

- Sessions are an httpOnly, SameSite=Lax cookie holding an HS256 JWT. Writes also require an allowed `Origin`.
- WebSocket connections need a 60-second, single-use ticket (claimed in Redis) plus an allowed `Origin`.
- Every room action checks membership and role on the server. Viewers cannot draw, record or change members.
- Board elements are sanitized against an allow-list of Fabric types and properties, with a size cap.
- Limits: sign-in by IP and by account, a token bucket per socket, a chat flood limit, a cap on connections per user, and a cap on message size.
- Strict CSP (`object-src 'none'`, `frame-ancestors 'none'`, no `unsafe-eval` in production) plus helmet on the API.

Known and accepted: `script-src` keeps `'unsafe-inline'` because Next.js inlines its bootstrap scripts (removing it needs a nonce setup). `pnpm audit` still reports Fabric.js advisories that only affect SVG export (the app exports PNG only), and a zod advisory about oversized inputs, which the body and message size caps bound. Both fixes are breaking major upgrades.
