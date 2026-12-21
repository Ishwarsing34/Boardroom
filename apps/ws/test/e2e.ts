/**
 * End-to-end and security checks against running servers.
 *   API_URL=http://localhost:3001 WS_URL=ws://localhost:8080 pnpm --filter ws test:e2e
 * Creates throwaway users and rooms in the configured database.
 */
import WebSocket from "ws";

const API = process.env.API_URL ?? "http://localhost:3001";
const WS = process.env.WS_URL ?? "ws://localhost:8080";
const ORIGIN = process.env.WEB_ORIGIN ?? "http://localhost:3005";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, extra?: unknown) {
  if (ok) {
    passed++;
    console.log(`  \u2713 ${name}`);
  } else {
    failed++;
    console.log(`  \u2717 ${name}`, extra ?? "");
  }
}

class Client {
  cookie = "";
  rawCookie = "";
  ip = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  constructor(public name: string) {}
  async req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(API + path, {
      method,
      headers: {
        "content-type": "application/json",
        origin: ORIGIN,
        "x-forwarded-for": this.ip,
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const set = res.headers.get("set-cookie");
    if (set) {
      this.rawCookie = set;
      this.cookie = set.split(";")[0]!;
    }
    let json: any = null;
    try {
      json = await res.json();
    } catch {}
    return { status: res.status, json };
  }
  async ticket() {
    return (await this.req("GET", "/auth/ws-ticket")).json.ticket as string;
  }
}

interface Sock {
  ws: WebSocket;
  inbox: any[];
  send(m: unknown): void;
  waitFor(pred: (m: any) => boolean, ms?: number): Promise<any>;
  closed: Promise<number>;
}

function openSocket(url: string, origin = ORIGIN): Promise<Sock> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { origin });
    const inbox: any[] = [];
    const waiters: { pred: (m: any) => boolean; resolve: (m: any) => void }[] = [];
    const closed = new Promise<number>((r) => ws.on("close", (code) => r(code)));
    ws.on("message", (raw) => {
      const m = JSON.parse(raw.toString());
      inbox.push(m);
      for (const w of [...waiters]) if (w.pred(m)) {
        waiters.splice(waiters.indexOf(w), 1);
        w.resolve(m);
      }
    });
    ws.on("open", () =>
      resolve({
        ws,
        inbox,
        closed,
        send: (m) => ws.send(typeof m === "string" ? m : JSON.stringify(m)),
        waitFor: (pred, ms = 3000) =>
          new Promise((res, rej) => {
            const hit = inbox.find(pred);
            if (hit) return res(hit);
            const w = { pred, resolve: res };
            waiters.push(w);
            setTimeout(() => {
              const i = waiters.indexOf(w);
              if (i >= 0) {
                waiters.splice(i, 1);
                rej(new Error("timeout"));
              }
            }, ms);
          }),
      }),
    );
    ws.on("unexpected-response", (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
    ws.on("error", reject);
  });
}

const gets = (p: Promise<unknown>) => p.then(() => true, () => false);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function healthy() {
  const [a, b] = await Promise.all([
    fetch(API + "/healthcheck").then((r) => r.ok, () => false),
    fetch(WS.replace("ws", "http") + "/healthcheck").then((r) => r.ok, () => false),
  ]);
  return a && b;
}

async function main() {
  const tag = Date.now().toString(36);
  const alice = new Client("alice");
  const bob = new Client("bob");
  const eve = new Client("eve");

  console.log("Auth");
  let r = await alice.req("POST", "/auth/signup", { username: "Alice", email: `alice-${tag}@test.dev`, password: "correct horse 1" });
  check("signup works", r.status === 201 && !!alice.cookie, r);
  check("session cookie is HttpOnly + SameSite", /HttpOnly/i.test(alice.rawCookie) && /SameSite=Lax/i.test(alice.rawCookie), alice.rawCookie);
  r = await new Client("x").req("POST", "/auth/signup", { username: "Alice2", email: `alice-${tag}@test.dev`, password: "correct horse 1" });
  check("duplicate email gives 409", r.status === 409, r);
  r = await new Client("x").req("POST", "/auth/signup", { email: "nope" });
  check("invalid signup body gives 400", r.status === 400, r);
  r = await new Client("x").req("POST", "/auth/signup", "{bad json");
  check("malformed JSON gives 400", r.status === 400, r);
  r = await new Client("x").req("POST", "/auth/signup", { username: "a", email: `s-${tag}@test.dev`, password: "short" });
  check("weak password / short name rejected", r.status === 400, r);
  check("HTTP server still alive after bad input", await healthy());
  await bob.req("POST", "/auth/signup", { username: "Bob", email: `bob-${tag}@test.dev`, password: "correct horse 2" });
  await eve.req("POST", "/auth/signup", { username: "Eve", email: `eve-${tag}@test.dev`, password: "correct horse 3" });
  r = await new Client("x").req("POST", "/auth/signin", { email: `alice-${tag}@test.dev`, password: "wrong password" });
  check("wrong password gives 401", r.status === 401, r);
  r = await new Client("x").req("GET", "/rooms");
  check("rooms need auth", r.status === 401, r);
  r = await new Client("x").req("GET", "/auth/me", undefined, { cookie: "cc_session=eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0." });
  check("forged alg=none token rejected", r.status === 401, r);
  let lockedOut = false;
  for (let i = 0; i < 12; i++) {
    const attacker = new Client("attacker"); // new IP every attempt
    const res = await attacker.req("POST", "/auth/signin", { email: `bob-${tag}@test.dev`, password: `guess-${i}` });
    if (res.status === 429) lockedOut = true;
  }
  check("password guessing on one account is limited even with rotating IPs", lockedOut);
  r = await alice.req("POST", "/rooms", { name: "x" }, { origin: "https://evil.example" });
  check("cross-origin POST blocked", r.status === 403, r);

  console.log("Rooms");
  r = await alice.req("POST", "/rooms", { name: `Board ${tag}` });
  check("owner creates room", r.status === 201, r);
  const roomId: string = r.json.room.id;
  r = await alice.req("POST", "/rooms", { name: `Other ${tag}` });
  const otherRoom: string = r.json.room.id;
  r = await bob.req("GET", "/rooms");
  check("other users don't see private rooms", r.json.rooms.length === 0, r.json);
  r = await bob.req("GET", `/rooms/${roomId}`);
  check("non-member gets 404 on room", r.status === 404, r);
  r = await bob.req("POST", `/rooms/${roomId}/join`);
  check("join by link gives VIEWER", r.json?.room?.role === "VIEWER", r);
  r = await bob.req("PATCH", `/rooms/${roomId}/members/${(await bob.req("GET", "/auth/me")).json.user.id}`, { role: "EDITOR" });
  check("viewer cannot promote self", r.status === 403, r);
  r = await bob.req("DELETE", `/rooms/${roomId}`);
  check("viewer cannot delete room", r.status === 403, r);
  r = await bob.req("GET", `/rooms/../rooms`);
  check("path tricks don't leak", r.status !== 200 || Array.isArray(r.json?.rooms), r);

  console.log("WebSocket auth");
  check("no ticket rejected", !(await gets(openSocket(WS))));
  check("garbage ticket rejected", !(await gets(openSocket(`${WS}?ticket=abc.def.ghi`))));
  const t1 = await alice.ticket();
  check("wrong origin rejected", !(await gets(openSocket(`${WS}?ticket=${t1}`, "https://evil.example"))));
  const t2 = await alice.ticket();
  const a = await openSocket(`${WS}?ticket=${t2}`);
  check("valid ticket accepted", true);
  check("ticket cannot be reused", !(await gets(openSocket(`${WS}?ticket=${t2}`))));
  check("WS server alive after bad handshakes", await healthy());

  const b = await openSocket(`${WS}?ticket=${await bob.ticket()}`);
  const e = await openSocket(`${WS}?ticket=${await eve.ticket()}`);

  console.log("Rooms over WebSocket");
  a.send({ type: "join", roomId });
  const joinedA = await a.waitFor((m) => m.type === "joined");
  check("owner joins with OWNER role", joinedA.you.role === "OWNER", joinedA.you);
  b.send({ type: "join", roomId });
  const joinedB = await b.waitFor((m) => m.type === "joined");
  check("viewer joins with VIEWER role", joinedB.you.role === "VIEWER");
  await a.waitFor((m) => m.type === "presence:join");
  check("owner sees viewer arrive", true);
  e.send({ type: "join", roomId });
  const eveErr = await e.waitFor((m) => m.type === "error");
  check("non-member cannot join over WS", eveErr.code === "not_member", eveErr);

  console.log("Drawing permissions");
  const rect = { id: `r-${tag}`, type: "Rect", data: { left: 10, top: 10, width: 50, height: 40, fill: "#ff0", stroke: "#fff" } };
  a.send({ type: "element:upsert", roomId, element: rect });
  const got = await b.waitFor((m) => m.type === "element:upsert");
  check("owner drawing reaches viewer", got.element.id === rect.id);
  b.send({ type: "element:upsert", roomId, element: { ...rect, id: `b-${tag}` } });
  const denied = await b.waitFor((m) => m.type === "error" && m.code === "forbidden");
  check("viewer cannot draw", !!denied);
  e.send({ type: "element:upsert", roomId, element: { ...rect, id: `e-${tag}` } });
  const eDenied = await e.waitFor((m) => m.type === "error" && m.code === "not_joined");
  check("non-member cannot draw into room", !!eDenied);
  a.send({ type: "element:upsert", roomId: otherRoom, element: { ...rect, id: `x-${tag}` } });
  const crossRoom = await a.waitFor((m) => m.type === "error" && m.code === "not_joined");
  check("cannot write to a room you haven't joined (old cross-room bug)", !!crossRoom);

  const bobId = (await bob.req("GET", "/auth/me")).json.user.id;
  r = await alice.req("PATCH", `/rooms/${roomId}/members/${bobId}`, { role: "EDITOR" });
  check("owner grants editor", r.json?.role === "EDITOR", r);
  await b.waitFor((m) => m.type === "role:changed" && m.role === "EDITOR");
  check("viewer is told about new role live", true);
  b.send({ type: "element:upsert", roomId, element: { ...rect, id: `b2-${tag}`, data: { ...rect.data, left: 100 } } });
  const fromBob = await a.waitFor((m) => m.type === "element:upsert" && m.element.id === `b2-${tag}`);
  check("editor can draw after grant", !!fromBob);
  b.send({ type: "board:clear", roomId });
  const noClear = await b.waitFor((m) => m.type === "error" && m.code === "forbidden" && /clear/.test(m.message));
  check("editor cannot clear board", !!noClear);

  console.log("Sanitizing");
  a.send({
    type: "element:upsert",
    roomId,
    element: {
      id: `evil-${tag}`,
      type: "Rect",
      data: {
        left: 1,
        fill: { type: "pattern", source: "https://evil.example/track.png" },
        clipPath: { type: "Image", src: "https://evil.example/x.png" },
        __proto__: { polluted: true },
      },
    },
  });
  const evil = await b.waitFor((m) => m.type === "element:upsert" && m.element.id === `evil-${tag}`);
  check("remote image/pattern and clipPath stripped", evil.element.data.clipPath === undefined && evil.element.data.fill === undefined, evil.element.data);
  a.send({ type: "element:upsert", roomId, element: { id: `img-${tag}`, type: "Image", data: { src: "https://evil.example" } } });
  const badType = await a.waitFor((m) => m.type === "error" && m.code === "bad_message");
  check("disallowed element type rejected", !!badType);

  console.log("Robustness");
  e.send("{not json");
  await e.waitFor((m) => m.code === "bad_message");
  e.send({ type: "join" });
  e.send({ type: "element:upsert", roomId: { $ne: 1 } });
  e.send({ type: "nope" });
  await sleep(200);
  check("WS server alive after malformed messages", await healthy());
  const big = await openSocket(`${WS}?ticket=${await eve.ticket()}`);
  big.send({ type: "chat:send", roomId, content: "x".repeat(400 * 1024) });
  const code = await Promise.race([big.closed, sleep(3000).then(() => 0)]);
  // 1009 directly; behind a proxy (Render) the close frame is lost and the client sees 1006.
  check("oversized frame closes the socket", code === 1009 || code === 1006, code);
  const flood = await openSocket(`${WS}?ticket=${await eve.ticket()}`);
  for (let i = 0; i < 400; i++) flood.send({ type: "ping" });
  const limited = await flood.waitFor((m) => m.code === "rate_limited").then(() => true, () => false);
  check("message flood is rate limited", limited);
  check("WS server alive after flood", await healthy());

  console.log("Chat");
  b.send({ type: "chat:send", roomId, content: "<img src=x onerror=alert(1)> hi" });
  const chat = await a.waitFor((m) => m.type === "chat:message");
  check("chat message delivered (rendered as text by React)", chat.message.username === "Bob");
  for (let i = 0; i < 8; i++) b.send({ type: "chat:send", roomId, content: `spam ${i}` });
  const chatLimited = await b.waitFor((m) => m.code === "chat_rate_limited").then(() => true, () => false);
  check("chat flood is limited", chatLimited);
  r = await alice.req("GET", `/rooms/${roomId}/messages`);
  check("chat history stored", r.json.messages.length >= 1, r);
  r = await eve.req("GET", `/rooms/${roomId}/messages`);
  check("non-member cannot read chat", r.status === 404, r);

  console.log("Video signalling");
  a.send({ type: "rtc:join", roomId });
  await a.waitFor((m) => m.type === "rtc:peers");
  b.send({ type: "rtc:join", roomId });
  const peersB = await b.waitFor((m) => m.type === "rtc:peers");
  check("second caller sees first", peersB.peers.length === 1, peersB);
  b.send({ type: "rtc:signal", roomId, to: joinedA.you.connId, signal: { sdp: { type: "offer", sdp: "v=0" } } });
  const sig = await a.waitFor((m) => m.type === "rtc:signal");
  check("offer relayed to peer", sig.from === joinedB.you.connId);
  e.send({ type: "rtc:signal", roomId, to: joinedA.you.connId, signal: { sdp: { type: "offer", sdp: "v=0" } } });
  const noSig = await e.waitFor((m) => m.code === "not_in_call");
  check("outsider cannot signal into call", !!noSig);

  console.log("Recording");
  b.send({ type: "recording:start", roomId });
  await b.waitFor((m) => m.type === "error" && /record/.test(m.message));
  check("editor cannot start recording", true);
  a.send({ type: "recording:start", roomId });
  await b.waitFor((m) => m.type === "recording:started");
  a.send({ type: "element:upsert", roomId, element: { ...rect, data: { ...rect.data, left: 200 } } });
  a.send({ type: "element:delete", roomId, ids: [`b2-${tag}`] });
  await sleep(300);
  a.send({ type: "recording:stop", roomId });
  await b.waitFor((m) => m.type === "recording:stopped");
  await sleep(1200);
  r = await bob.req("GET", `/rooms/${roomId}/recordings`);
  check("recording listed", r.json.recordings.length === 1 && r.json.recordings[0].events === 2, r.json);
  const recId = r.json.recordings[0]?.id;
  r = await bob.req("GET", `/recordings/${recId}`);
  check("recording has snapshot and events", Array.isArray(r.json.recording.snapshot) && r.json.recording.events.length === 2);
  r = await eve.req("GET", `/recordings/${recId}`);
  check("non-member cannot read recording", r.status === 404, r);
  r = await bob.req("DELETE", `/recordings/${recId}`);
  check("editor cannot delete recording", r.status === 403, r);

  console.log("Persistence");
  const late = await openSocket(`${WS}?ticket=${await bob.ticket()}`);
  late.send({ type: "join", roomId });
  const lateJoin = await late.waitFor((m) => m.type === "joined");
  check("late joiner receives saved board", lateJoin.elements.some((el: any) => el.id === rect.id && el.data.left === 200), lateJoin.elements);
  check("late joiner receives chat history", lateJoin.messages.length >= 1);

  console.log("Removal");
  r = await alice.req("DELETE", `/rooms/${roomId}/members/${bobId}`);
  check("owner removes member", r.status === 200, r);
  await b.waitFor((m) => m.type === "member:removed");
  b.send({ type: "element:upsert", roomId, element: { ...rect, id: `after-${tag}` } });
  const afterRemoval = await b.waitFor((m) => m.code === "not_joined");
  check("removed member loses live access", !!afterRemoval);

  for (const s of [a, b, e, flood, late]) s.ws.close();
  await alice.req("DELETE", `/rooms/${roomId}`);
  await alice.req("DELETE", `/rooms/${otherRoom}`);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
