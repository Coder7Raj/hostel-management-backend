import { asyncHandler } from "../../utils/async-handler.js";

import { bulkMealPlanSchema, dateParamSchema } from "./meal-plan.validation.js";

import {
  correctHistoricalMealPlans,
  getDailyMealPlans,
  lockDailyMealPlans,
  publishDailyMealPlans,
  reviewDailyMealPlans,
  saveDailyMealPlans,
} from "./meal-plan.service.js";

export const getDailyMealPlansController = asyncHandler(async (req, res) => {
  const { date } = dateParamSchema.parse(req.params);

  const result = await getDailyMealPlans({
    workspaceId: req.workspaceId,
    cycleId: req.params.cycleId,
    dateString: date,
  });

  res.status(200).json({
    success: true,
    data: result,
  });
});

export const saveDailyMealPlansController = asyncHandler(async (req, res) => {
  const { date } = dateParamSchema.parse(req.params);
  const body = bulkMealPlanSchema.parse(req.body);

  const result = await saveDailyMealPlans({
    workspaceId: req.workspaceId,
    cycleId: req.params.cycleId,
    dateString: date,
    plans: body.plans,
    correctionReason: body.correctionReason,
    actorUserId: req.user.id,
  });

  res.status(200).json({
    success: true,
    message: "Meal plans saved successfully.",
    data: result,
  });
});

export const reviewDailyMealPlansController = asyncHandler(async (req, res) => {
  const { date } = dateParamSchema.parse(req.params);

  const result = await reviewDailyMealPlans({
    workspaceId: req.workspaceId,
    cycleId: req.params.cycleId,
    dateString: date,
    actorUserId: req.user.id,
  });

  res.status(200).json({
    success: true,
    message: "Daily meal plans moved to review.",
    data: result,
  });
});

export const publishDailyMealPlansController = asyncHandler(
  async (req, res) => {
    const { date } = dateParamSchema.parse(req.params);

    const result = await publishDailyMealPlans({
      workspaceId: req.workspaceId,
      cycleId: req.params.cycleId,
      dateString: date,
      actorUserId: req.user.id,
    });

    res.status(200).json({
      success: true,
      message: "Daily meal plans published successfully.",
      data: result,
    });
  },
);

export const lockDailyMealPlansController = asyncHandler(async (req, res) => {
  const { date } = dateParamSchema.parse(req.params);

  const result = await lockDailyMealPlans({
    workspaceId: req.workspaceId,
    cycleId: req.params.cycleId,
    dateString: date,
    actorUserId: req.user.id,
  });

  res.status(200).json({
    success: true,
    message: "Daily meal plans locked successfully.",
    data: result,
  });
});

export const correctHistoricalMealPlansController = asyncHandler(
  async (req, res) => {
    const { date } = dateParamSchema.parse(req.params);
    const body = bulkMealPlanSchema.parse(req.body);

    const result = await correctHistoricalMealPlans({
      workspaceId: req.workspaceId,
      cycleId: req.params.cycleId,
      dateString: date,
      plans: body.plans,
      correctionReason: body.correctionReason,
      actorUserId: req.user.id,
    });

    res.status(200).json({
      success: true,
      message: "Historical meal plans corrected successfully.",
      data: result,
    });
  },
);
