import { asyncHandler } from "../../utils/async-handler.js";
import { HttpError } from "../../utils/http-error.js";

import {
  getMyNotifications,
  getMyUnreadNotificationCount,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from "./notification.service.js";

import {
  notificationIdSchema,
  notificationQuerySchema,
} from "./notification.validation.js";

function validate(schema, data) {
  const result = schema.safeParse(data);

  if (!result.success) {
    throw new HttpError(
      400,
      result.error.issues.map((issue) => issue.message).join(", "),
    );
  }

  return result.data;
}

export const getMyNotificationsController = asyncHandler(async (req, res) => {
  const filters = validate(notificationQuerySchema, req.query);

  const data = await getMyNotifications({
    workspaceId: req.workspaceId,
    membershipId: req.membership.id,
    filters,
  });

  res.status(200).json({
    success: true,
    message: "Notifications retrieved successfully.",
    data,
  });
});

export const getMyUnreadNotificationCountController = asyncHandler(
  async (req, res) => {
    const data = await getMyUnreadNotificationCount({
      workspaceId: req.workspaceId,
      membershipId: req.membership.id,
    });

    res.status(200).json({
      success: true,
      data,
    });
  },
);

export const markNotificationAsReadController = asyncHandler(
  async (req, res) => {
    const params = validate(notificationIdSchema, req.params);

    const data = await markNotificationAsRead({
      workspaceId: req.workspaceId,
      membershipId: req.membership.id,
      notificationId: params.notificationId,
    });

    res.status(200).json({
      success: true,
      message: "Notification marked as read.",
      data,
    });
  },
);

export const markAllNotificationsAsReadController = asyncHandler(
  async (req, res) => {
    const data = await markAllNotificationsAsRead({
      workspaceId: req.workspaceId,
      membershipId: req.membership.id,
    });

    res.status(200).json({
      success: true,
      message: "All notifications marked as read.",
      data,
    });
  },
);
