import { Router } from "express";
import bcrypt from "bcrypt";
import rateLimit from "express-rate-limit";
import { SigninSchema, SignupSchema } from "@repo/common";
import { prismaClient } from "@repo/db/db";
import { HttpError } from "../lib/errors";
import {
  clearSession,
  issueWsTicket,
  requireAuth,
  setSession,
  type AuthedRequest,
} from "../lib/auth";

export const authRouter = Router();

// Brute-force protection for credential endpoints.
const credentialLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many attempts, try again later", code: "rate_limited" },
});

// Per-account limit: stops password guessing on one account even if the attacker rotates IPs
// (or spoofs X-Forwarded-For). Only failed attempts count.
const accountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase().slice(0, 254) : "";
    return `acct:${email}`;
  },
  message: { error: "Too many attempts for this account, try again later", code: "rate_limited" },
});

// Compared against when the email is unknown, so response time does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

const publicUser = (u: { id: string; email: string; username: string }) => ({
  id: u.id,
  email: u.email,
  username: u.username,
});

authRouter.post("/signup", credentialLimiter, async (req, res) => {
  const body = SignupSchema.parse(req.body);
  const existing = await prismaClient.user.findUnique({ where: { email: body.email } });
  if (existing) throw new HttpError(409, "An account with this email already exists", "email_taken");
  const user = await prismaClient.user.create({
    data: {
      email: body.email,
      username: body.username,
      password: await bcrypt.hash(body.password, 12),
    },
  });
  setSession(res, user.id);
  res.status(201).json({ user: publicUser(user) });
});

authRouter.post("/signin", credentialLimiter, accountLimiter, async (req, res) => {
  const body = SigninSchema.parse(req.body);
  const user = await prismaClient.user.findUnique({ where: { email: body.email } });
  const ok = await bcrypt.compare(body.password, user?.password ?? DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, "Invalid email or password", "bad_credentials");
  setSession(res, user.id);
  res.json({ user: publicUser(user) });
});

authRouter.post("/logout", (_req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

authRouter.get("/me", requireAuth, async (req: AuthedRequest, res) => {
  const user = await prismaClient.user.findUnique({ where: { id: req.userId! } });
  if (!user) {
    clearSession(res);
    throw new HttpError(401, "Not signed in", "unauthorized");
  }
  res.json({ user: publicUser(user) });
});

authRouter.get("/ws-ticket", requireAuth, (req: AuthedRequest, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ ticket: issueWsTicket(req.userId!) });
});
