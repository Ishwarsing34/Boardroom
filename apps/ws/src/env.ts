import "dotenv/config";
import { z } from "zod";

const parsed = z
  .object({
    PORT: z.coerce.number().int().default(8080),
    DATABASE_URL: z.string().min(1),
    JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
    REDIS_URL: z.string().default("redis://localhost:6379"),
    WEB_ORIGIN: z.string().default("http://localhost:3005"),
  })
  .safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}
export const env = parsed.data;
export const allowedOrigins = env.WEB_ORIGIN.split(",").map((s) => s.trim()).filter(Boolean);
