/**
 * API and WebSocket server in one process on one port, for hosts that bill or sleep per service
 * (the live demo runs this as a single Render service). Locally the two still run separately.
 */
import { createApp } from "../../http/src/app";
import { connectRedis } from "../../http/src/lib/redis";
import { start } from "./server";

connectRedis().catch((err) => console.error("Redis unavailable for the API:", err.message));
start(createApp());

// Render's free plan sleeps a service after ~15 minutes without inbound requests. A request to our
// own public URL goes back in through Render's proxy, so this keeps the service awake once it is up.
const selfUrl = process.env.RENDER_EXTERNAL_URL;
if (selfUrl && process.env.KEEP_AWAKE !== "false") {
  setInterval(() => {
    fetch(`${selfUrl}/healthcheck`).catch(() => {});
  }, 10 * 60_000).unref();
}
