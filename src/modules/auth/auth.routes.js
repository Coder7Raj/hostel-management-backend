import { Router } from "express";

import { login, logout, refresh, register } from "./auth.controller.js";

import { authenticate } from "../../middleware/authenticate.js";

const router = Router();

router.post("/register", register);
router.post("/login", login);
router.post("/refresh", refresh);
router.post("/logout", logout);

router.post("/logout-all", authenticate, async (req, res, next) => {
  try {
    const { prisma } = await import("../../database/prisma.js");

    await prisma.refreshSession.updateMany({
      where: {
        userId: req.user.id,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    res.clearCookie("refreshToken", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
      path: "/api/auth",
    });

    res.status(200).json({
      success: true,
      message: "All sessions have been logged out.",
    });
  } catch (error) {
    next(error);
  }
});

export default router;
