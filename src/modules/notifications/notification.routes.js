import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { requireWorkspace } from "../../middleware/require-workspace.js";

import {
  getMyNotificationsController,
  getMyUnreadNotificationCountController,
  markAllNotificationsAsReadController,
  markNotificationAsReadController,
} from "./notification.controller.js";

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireWorkspace);

router.get("/", getMyNotificationsController);

router.get("/unread-count", getMyUnreadNotificationCountController);

router.patch("/read-all", markAllNotificationsAsReadController);

router.patch("/:notificationId/read", markNotificationAsReadController);

export default router;
