import { env } from "../../config/env.js";
import { asyncHandler } from "../../utils/async-handler.js";

import {
  loginUser,
  logoutUser,
  refreshUserSession,
  registerUser,
} from "./auth.service.js";

import { loginSchema, registerSchema } from "./auth.validation.js";

const refreshCookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: env.NODE_ENV === "production" ? "none" : "lax",
  path: "/api/auth",
  maxAge: env.REFRESH_TOKEN_EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000,
};

function setRefreshCookie(res, token) {
  res.cookie("refreshToken", token, refreshCookieOptions);
}

function clearRefreshCookie(res) {
  res.clearCookie("refreshToken", {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: env.NODE_ENV === "production" ? "none" : "lax",
    path: "/api/auth",
  });
}

export const register = asyncHandler(async (req, res) => {
  const data = registerSchema.parse(req.body);

  const result = await registerUser(data);

  setRefreshCookie(res, result.refreshToken);

  res.status(201).json({
    success: true,
    message: "Account created successfully.",
    user: result.user,
    accessToken: result.accessToken,
  });
});

export const login = asyncHandler(async (req, res) => {
  const data = loginSchema.parse(req.body);

  const result = await loginUser(data);

  setRefreshCookie(res, result.refreshToken);

  res.status(200).json({
    success: true,
    message: "Login successful.",
    user: result.user,
    accessToken: result.accessToken,
  });
});

export const refresh = asyncHandler(async (req, res) => {
  const result = await refreshUserSession(req.cookies.refreshToken);

  setRefreshCookie(res, result.refreshToken);

  res.status(200).json({
    success: true,
    message: "Session refreshed.",
    user: result.user,
    accessToken: result.accessToken,
  });
});

export const logout = asyncHandler(async (req, res) => {
  await logoutUser(req.cookies.refreshToken);

  clearRefreshCookie(res);

  res.status(200).json({
    success: true,
    message: "Logged out successfully.",
  });
});
