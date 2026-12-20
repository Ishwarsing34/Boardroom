import type { CookieOptions, NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { env } from "../env";
import { HttpError } from "./errors";

export const SESSION_COOKIE = "cc_session";
const SESSION_TTL_S = 60 * 60 * 24 * 7; // 7 days
const TICKET_TTL_S = 60;

export interface AuthedRequest extends Request {
  userId?: string;
}

const cookieOptions: CookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: env.COOKIE_SECURE,
  path: "/",
};

export function setSession(res: Response, userId: string) {
  const token = jwt.sign({ sub: userId, aud: "session" }, env.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: SESSION_TTL_S,
  });
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: SESSION_TTL_S * 1000 });
}

export function clearSession(res: Response) {
  res.clearCookie(SESSION_COOKIE, cookieOptions);
}

/** Short-lived, single-use token the browser presents when opening the WebSocket. */
export function issueWsTicket(userId: string) {
  return jwt.sign({ sub: userId, aud: "ws", jti: randomUUID() }, env.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: TICKET_TTL_S,
  });
}

export function requireAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== "string" || !token) return next(new HttpError(401, "Not signed in", "unauthorized"));
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ["HS256"],
      audience: "session",
    }) as jwt.JwtPayload;
    if (typeof payload.sub !== "string") throw new Error("no sub");
    req.userId = payload.sub;
    next();
  } catch {
    next(new HttpError(401, "Session expired", "unauthorized"));
  }
}
