// import { Router } from "express";

// import { authenticate } from "../../middleware/authenticate.js";
// import { requireRole } from "../../middleware/require-role.js";
// import { requireWorkspace } from "../../middleware/require-workspace.js";

// import {
//   closeCycleController,
//   createCycleController,
//   financialSummaryController,
//   getCycleController,
//   listCyclesController,
//   openCycleController,
//   readyCycleController,
//   reopenCycleController,
// } from "./monthly-cycle.controller.js";

// const router = Router({ mergeParams: true });

// router.use(authenticate);
// router.use(requireWorkspace);
// router.use(requireRole("MAIN_ADMIN"));

// router.post("/", createCycleController);
// router.get("/", listCyclesController);
// router.get("/:cycleId/financial-summary", financialSummaryController);
// router.get("/:cycleId", getCycleController);

// router.post("/:cycleId/open", openCycleController);
// router.post("/:cycleId/ready-for-review", readyCycleController);
// router.post("/:cycleId/close", closeCycleController);
// router.post("/:cycleId/reopen", reopenCycleController);

// export default router;

import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/require-role.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";

import {
  closeCycleController,
  createCycleController,
  financialSummaryController,
  getCycleController,
  listCyclesController,
  openCycleController,
  readyCycleController,
  reopenCycleController,
} from "./monthly-cycle.controller.js";

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireWorkspace);

// All active workspace members can read cycle dates and statuses.
router.get("/", listCyclesController);
router.get("/:cycleId", getCycleController);

// Financial summaries remain Main Admin-only.
router.get(
  "/:cycleId/financial-summary",
  requireRole("MAIN_ADMIN"),
  financialSummaryController,
);

// Monthly cycle lifecycle actions are Main Admin-only.
router.post("/", requireRole("MAIN_ADMIN"), createCycleController);
router.post("/:cycleId/open", requireRole("MAIN_ADMIN"), openCycleController);
router.post(
  "/:cycleId/ready-for-review",
  requireRole("MAIN_ADMIN"),
  readyCycleController,
);
router.post("/:cycleId/close", requireRole("MAIN_ADMIN"), closeCycleController);
router.post(
  "/:cycleId/reopen",
  requireRole("MAIN_ADMIN"),
  reopenCycleController,
);

export default router;
