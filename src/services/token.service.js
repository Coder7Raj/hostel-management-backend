import jwt from "jsonwebtoken";
import { createHash, randomUUID } from "node:crypto";
import { env } from "../config/env.js";

export function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function createAccessToken(userId) {
  return jwt.sign({ sub: userId, type: "access" }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.ACCESS_TOKEN_EXPIRES_IN,
  });
}

export function createRefreshToken(userId, sessionId) {
  return jwt.sign(
    { sub: userId, sessionId, type: "refresh" },
    env.JWT_REFRESH_SECRET,
    { expiresIn: `${env.REFRESH_TOKEN_EXPIRES_IN_DAYS}d` },
  );
}

export function verifyAccessToken(token) {
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET);

  if (payload.type !== "access") {
    throw new Error("Invalid access token.");
  }

  return payload;
}

export function verifyRefreshToken(token) {
  const payload = jwt.verify(token, env.JWT_REFRESH_SECRET);

  if (payload.type !== "refresh") {
    throw new Error("Invalid refresh token.");
  }

  return payload;
}

export function generateSessionId() {
  return randomUUID();
}
