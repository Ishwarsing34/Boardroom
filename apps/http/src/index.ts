import { env } from "./env";
import { createApp } from "./app";
import { connectRedis } from "./lib/redis";

connectRedis().catch((err) => console.error("Redis unavailable, live updates disabled:", err.message));

createApp().listen(env.PORT, () => {
  console.log(`HTTP API listening on :${env.PORT}`);
});

process.on("unhandledRejection", (err) => console.error("Unhandled rejection:", err));
