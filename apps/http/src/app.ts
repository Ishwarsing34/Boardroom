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
  // Only trust X-Forwarded-For from a proxy on this machine (the Next.js dev server / reverse proxy).
  app.set("trust proxy", process.env.TRUST_PROXY ?? "loopback");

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
