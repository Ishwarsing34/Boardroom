<p align="center"><img src="apps/web/public/logo.svg" width="96" alt="Boardroom logo"></p>

<h1 align="center">Boardroom</h1>

A real-time collaborative whiteboard. Create a board, share the link, and draw together with live cursors, chat in the room, jump on a video call with screen share, and replay any recorded session stroke by stroke.

<p align="center"><b><a href="https://boardroom-beta-lemon.vercel.app">Live demo → boardroom-beta-lemon.vercel.app</a></b></p>

![Two people on one board: live cursor, presence avatars, room chat and a recording in progress](docs/screenshots/app-room-collab.png)

| Share & members | Session replay |
|---|---|
| ![Members dialog with roles and invite link](docs/screenshots/app-members.png) | ![Replay player with timeline](docs/screenshots/app-replay.png) |
| **Dashboard** | **Sign up** |
| ![Dashboard with boards and recordings](docs/screenshots/app-dashboard.png) | ![Sign-up page](docs/screenshots/app-signin.png) |
| **Board, light theme** | **Board, dark theme** |
| ![Board in light mode](docs/screenshots/room-light.png) | ![The same board in dark mode](docs/screenshots/room-dark.png) |
| **Landing page** | **Landing page, dark** |
| ![Landing page](docs/screenshots/landing-light.png) | ![Landing page in dark mode](docs/screenshots/landing-dark.png) |

> The live demo runs on free hosting tiers. The backend keeps itself awake, but if it was asleep (after a redeploy, for example) the first request can take up to a minute.

## Features

- **Live board.** Pen, rectangle, ellipse, line, arrow, text and eraser on an infinite canvas with pan, zoom, undo/redo and PNG export. Every change syncs to everyone in the room and is saved in Postgres.
- **Owner-controlled access.** Anyone with the link joins as a viewer. The owner promotes people to editor, demotes or removes them from the Members dialog, and the change applies instantly over the live connection.
- **Presence.** Named, coloured live cursors and avatars of who is in the room.
- **Room chat.** Persistent history with paging, typing indicators and unread badges.
- **Video calls.** WebRTC mesh calls (best for about 4–6 people) with mute, camera and screen share. Signalling runs over the existing WebSocket.
- **Call and chat sounds.** When someone starts a call you are not in, the board rings like a phone and shows a "Maya started a call" banner with Join and dismiss. Joining plays a connect chime, hanging up plays a falling "call ended" tone, and soft blips mark people joining or leaving your call. Incoming chat messages pop and sent ones tick. The sounds are synthesised with the Web Audio API (no audio files) and can be turned off from the board's ⋯ menu.
- **Session replay.** The owner records a session; the replay player has a timeline with event ticks, play/pause, speed control and keyboard seeking.
- **Light and dark themes.** Light by default, with a toggle on every screen that is remembered per browser. Strokes in the default ink switch between near-black and near-white so a board stays readable in either theme.
- **Landing page.** React Three Fiber hero with self-drawing ink strokes, a GSAP ScrollTrigger story, Lenis smooth scroll, Framer Motion reveals and Shery.js mouse follower and magnetic buttons. It respects reduced motion and falls back when WebGL is missing.

## Architecture

![Boardroom architecture](docs/architecture.svg)

The editable source is [`docs/architecture.excalidraw`](docs/architecture.excalidraw): open it at [excalidraw.com](https://excalidraw.com) (menu → Open). The diagram shows the production setup, where the API and the WebSocket server run in one process on one Render web service (`apps/ws/src/combined.ts`); locally the same pieces run on ports 3005 (web), 3001 (API) and 8080 (WebSocket), with Postgres and Redis in Docker.

**How a request flows**

1. **Pages and API calls go through Vercel.** The browser only talks to the Next.js app. Next rewrites every `/api/*` request to the Express API on Render, so the session cookie is set on the app's own domain (first-party, `httpOnly`, `SameSite=Lax`) and there is no CORS to configure.
2. **The API owns accounts and rooms.** It signs people in, creates rooms, manages members and roles, serves chat history and recordings, and reads and writes Postgres (Neon) through Prisma.
3. **Opening a board starts with a ticket.** The browser asks the API for a WebSocket ticket. The API stores it in Redis for 60 seconds and hands it back; the browser never sends its session token to the WebSocket server.
4. **Live collaboration runs over one WebSocket.** The browser connects straight to the Render service with that ticket; the same process that serves the API accepts the WebSocket upgrade. The server claims it from Redis (so it works once), checks the user's role in the room, and from then on carries board edits, cursors, presence, chat, call signalling and recording events.
5. **Redis lets the WebSocket server scale out.** Every room message is published on the Redis channel `cc:room:<id>`, and each WebSocket instance delivers it to its own connected users. With one instance this is a loop back to itself; with several behind a load balancer, users on different instances still see each other live.
6. **Everything that should survive a refresh is in Postgres.** Board elements, chat messages and recordings are written by the WebSocket server; a late joiner gets the current board on join.
7. **Calls are peer-to-peer.** Audio, video and screen share flow directly between browsers over WebRTC (a mesh, best for about 4–6 people). Only the signalling (offers, answers, ICE candidates) goes through the WebSocket. Strict networks may need a TURN relay.
8. **One shared contract.** `packages/common` holds the zod schemas for every message, the limits, the roles and the board element sanitizer. The web app, API and WebSocket server all import it, so a message the client can send is exactly a message the server will validate.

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

### Vercel + Render (how the live demo runs)

| Piece | Host |
|---|---|
| `apps/web` | Vercel, root directory `apps/web` |
| `apps/http` + `apps/ws` | One Render web service, Docker, `docker/Dockerfile.app` (runs `apps/ws/src/combined.ts`: the API and the WebSocket server on one port) |
| Postgres | Neon (pooled URL in `DATABASE_URL`, direct URL in `DIRECT_URL` for migrations) |
| Redis | Upstash (`rediss://` URL) |

- **Vercel env (build time):** `API_INTERNAL_URL` = the Render URL, `NEXT_PUBLIC_WS_URL` = `wss://` + the same Render host. Both are declared in `turbo.json`, because Turborepo's strict env mode drops undeclared variables from the build.
- **Render env:** `DATABASE_URL`, `DIRECT_URL`, `REDIS_URL`, `JWT_SECRET`, `WEB_ORIGIN` = the Vercel URL, `NODE_ENV=production`, `TRUST_PROXY=2` (Vercel, then Render's proxy).
- **No cold starts on the free plan:** one combined service fits the free plan's monthly hours when it never sleeps. While running it requests its own `RENDER_EXTERNAL_URL` every 10 minutes (set `KEEP_AWAKE=false` to turn this off), and `.github/workflows/keep-awake.yml` pings it every 10 minutes to wake it if it ever does sleep. Other free services in the same Render workspace share those hours.
- **Migrations:** `pnpm db:deploy` with `DATABASE_URL` and `DIRECT_URL` pointing at Neon.

### Self-hosted with Docker Compose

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
