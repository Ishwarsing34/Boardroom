import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { allowedOrigins } from "./env";
import { authRouter } from "./routes/auth";
import { roomsRouter } from "./routes/rooms";
import { recordingsRouter } from "./routes/recordings";
import { errorHandler, HttpError, notFound } from "./lib/errors";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  // TRUST_PROXY is the number of reverse proxies in front of Next.js. Next's /api rewrite
  // forwards X-Forwarded-For as it received it (it only fills it in when absent), so it does
  // not count as a hop. Express takes the client IP that many entries from the right, and
  // anything a client prepends is ignored, provided the outer proxy appends the real address
  // (nginx: $proxy_add_x_forwarded_for; Caddy does this by default). Without such a proxy,
  // clients control the header, so per-IP limits can be dodged; the per-account sign-in
  // limiter still applies. Non-numeric values (IP lists, "loopback") are passed to Express as-is.
  const trust = process.env.TRUST_PROXY ?? "1";
  app.set("trust proxy", /^\d+$/.test(trust) ? Number(trust) : trust);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || allowedOrigins.includes(origin)),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "64kb" }));
  app.use(cookieParser());

  // CSRF defence in depth: state-changing requests from a browser must come from an allowed origin.
  app.use((req, _res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const origin = req.get("origin");
    if (origin && !allowedOrigins.includes(origin)) return next(new HttpError(403, "Origin not allowed", "forbidden"));
    next();
  });

  app.use(
    rateLimit({
      windowMs: 60 * 1000,
      limit: 300,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      message: { error: "Too many requests", code: "rate_limited" },
    }),
  );

  app.get("/healthcheck", (_req, res) => {
    res.json({ ok: true });
  });
  app.use("/auth", authRouter);
  app.use("/rooms", roomsRouter);
  app.use("/recordings", recordingsRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
