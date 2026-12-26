import { Router } from "express";

import { checkMongoDB } from "../../database/mongodb.js";
import { checkPostgres } from "../../database/prisma.js";

const router = Router();

// Basic API availability check.
router.get("/live", (req, res) => {
  res.status(200).json({
    success: true,
    status: "alive",
    timestamp: new Date().toISOString(),
  });
});

// Check actual database availability.
router.get("/ready", async (req, res) => {
  const checks = {
    postgres: "disconnected",
    mongodb: "disconnected",
  };

  const results = await Promise.allSettled([checkPostgres(), checkMongoDB()]);

  checks.postgres =
    results[0].status === "fulfilled" ? "connected" : "disconnected";

  checks.mongodb =
    results[1].status === "fulfilled" ? "connected" : "disconnected";

  const isReady =
    checks.postgres === "connected" && checks.mongodb === "connected";

  res.status(isReady ? 200 : 503).json({
    success: isReady,
    status: isReady ? "ready" : "not_ready",
    databases: checks,
    timestamp: new Date().toISOString(),
  });
});

export default router;
