import { createClient } from "redis";
import { CONTROL_CHANNEL, type ControlEvent } from "@repo/common";
import { env } from "../env";

export const redis = createClient({ url: env.REDIS_URL });
redis.on("error", (err) => console.error("Redis error:", err.message));

export async function connectRedis() {
  await redis.connect();
}

/** Tell the WebSocket servers about a membership or room change. Never throws. */
export async function publishControl(event: ControlEvent) {
  try {
    if (redis.isReady) await redis.publish(CONTROL_CHANNEL, JSON.stringify(event));
  } catch (err) {
    console.error("Failed to publish control event:", err);
  }
}
