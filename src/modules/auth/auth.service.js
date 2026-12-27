import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { env } from "../../config/env.js";
import { prisma } from "../../database/prisma.js";

import {
  createAccessToken,
  createRefreshToken,
  hashToken,
  verifyRefreshToken,
} from "../../services/token.service.js";

const SALT_ROUNDS = 12;

const refreshExpiry = () => {
  const date = new Date();
  date.setDate(date.getDate() + env.REFRESH_TOKEN_EXPIRES_IN_DAYS);
  return date;
};

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    createdAt: user.createdAt,
  };
}

async function createSession(userId) {
  const sessionId = randomUUID();

  const refreshToken = createRefreshToken(userId, sessionId);

  await prisma.refreshSession.create({
    data: {
      id: sessionId,
      userId,
      tokenHash: hashToken(refreshToken),
      expiresAt: refreshExpiry(),
    },
  });

  return {
    accessToken: createAccessToken(userId),
    refreshToken,
  };
}

export async function registerUser(data) {
  const email = data.email.toLowerCase();

  const existingUser = await prisma.user.findUnique({
    where: { email },
  });

  if (existingUser) {
    const error = new Error("An account with this email already exists.");
    error.status = 409;
    throw error;
  }

  const passwordHash = await bcrypt.hash(data.password, SALT_ROUNDS);

  try {
    const user = await prisma.user.create({
      data: {
        name: data.name,
        email,
        passwordHash,
        phone: data.phone || null,
      },
    });

    const tokens = await createSession(user.id);

    return {
      user: publicUser(user),
      ...tokens,
    };
  } catch (error) {
    if (error.code === "P2002") {
      const conflict = new Error("An account with this email already exists.");
      conflict.status = 409;
      throw conflict;
    }

    throw error;
  }
}

export async function loginUser(data) {
  const email = data.email.toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user || !user.isActive) {
    const error = new Error("Invalid email or password.");
    error.status = 401;
    throw error;
  }

  const passwordMatches = await bcrypt.compare(
    data.password,
    user.passwordHash,
  );

  if (!passwordMatches) {
    const error = new Error("Invalid email or password.");
    error.status = 401;
    throw error;
  }

  const tokens = await createSession(user.id);

  return {
    user: publicUser(user),
    ...tokens,
  };
}

export async function refreshUserSession(refreshToken) {
  if (!refreshToken) {
    const error = new Error("Refresh token is required.");
    error.status = 401;
    throw error;
  }

  let payload;

  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    const error = new Error("Invalid or expired refresh token.");
    error.status = 401;
    throw error;
  }

  const oldHash = hashToken(refreshToken);

  const session = await prisma.refreshSession.findUnique({
    where: { id: payload.sessionId },
  });

  if (
    !session ||
    session.userId !== payload.sub ||
    session.tokenHash !== oldHash ||
    session.revokedAt ||
    session.expiresAt <= new Date()
  ) {
    const error = new Error("Refresh session is no longer valid.");
    error.status = 401;
    throw error;
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
  });

  if (!user || !user.isActive) {
    const error = new Error("User account is unavailable.");
    error.status = 401;
    throw error;
  }

  const newSessionId = randomUUID();
  const newRefreshToken = createRefreshToken(user.id, newSessionId);

  // Rotate the refresh token atomically.
  await prisma.$transaction(async (tx) => {
    const updated = await tx.refreshSession.updateMany({
      where: {
        id: session.id,
        tokenHash: oldHash,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { revokedAt: new Date() },
    });

    if (updated.count !== 1) {
      throw new Error("Refresh session has already been used.");
    }

    await tx.refreshSession.create({
      data: {
        id: newSessionId,
        userId: user.id,
        tokenHash: hashToken(newRefreshToken),
        expiresAt: refreshExpiry(),
      },
    });
  });

  return {
    user: publicUser(user),
    accessToken: createAccessToken(user.id),
    refreshToken: newRefreshToken,
  };
}

export async function logoutUser(refreshToken) {
  if (!refreshToken) return;

  try {
    const payload = verifyRefreshToken(refreshToken);

    await prisma.refreshSession.updateMany({
      where: {
        id: payload.sessionId,
        userId: payload.sub,
        tokenHash: hashToken(refreshToken),
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  } catch {
    // Invalid or expired tokens do not need to be revoked.
  }
}

export async function getCurrentUser(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      createdAt: true,
      isActive: true,
    },
  });

  if (!user || !user.isActive) {
    const error = new Error("User account not found or inactive.");
    error.status = 404;
    throw error;
  }

  return user;
}
