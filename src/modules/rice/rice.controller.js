import { asyncHandler } from "../../utils/async-handler.js";
import { HttpError } from "../../utils/http-error.js";

import {
  adjustmentSchema,
  consumptionSchema,
  cycleParamSchema,
  depositSchema,
} from "./rice.validation.js";

import {
  createRiceAdjustment,
  createRiceConsumption,
  createRiceDeposit,
  getRiceOverview,
} from "./rice.service.js";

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

export const getRiceOverviewController = asyncHandler(async (req, res) => {
  const params = validate(cycleParamSchema, req.params);

  const result = await getRiceOverview({
    workspaceId: req.workspaceId,
    cycleId: params.cycleId,
  });

  res.status(200).json({
    success: true,
    data: result,
  });
});

export const createRiceDepositController = asyncHandler(async (req, res) => {
  const params = validate(cycleParamSchema, req.params);
  const input = validate(depositSchema, req.body);

  const result = await createRiceDeposit({
    workspaceId: req.workspaceId,
    cycleId: params.cycleId,
    actorUserId: req.user.id,
    actorMembershipId: req.membership.id,
    input,
  });

  res.status(201).json({
    success: true,
    message: "Rice deposit recorded successfully.",
    data: result,
  });
});

export const createRiceConsumptionController = asyncHandler(
  async (req, res) => {
    const params = validate(cycleParamSchema, req.params);
    const input = validate(consumptionSchema, req.body);

    const result = await createRiceConsumption({
      workspaceId: req.workspaceId,
      cycleId: params.cycleId,
      actorUserId: req.user.id,
      actorMembershipId: req.membership.id,
      input,
    });

    res.status(201).json({
      success: true,
      message: "Rice consumption recorded successfully.",
      data: result,
    });
  },
);

export const createRiceAdjustmentController = asyncHandler(async (req, res) => {
  const params = validate(cycleParamSchema, req.params);
  const input = validate(adjustmentSchema, req.body);

  const result = await createRiceAdjustment({
    workspaceId: req.workspaceId,
    cycleId: params.cycleId,
    transactionId: req.params.transactionId,
    actorUserId: req.user.id,
    actorMembershipId: req.membership.id,
    isHistoricalCorrection: req.isHistoricalCorrection === true,
    input,
  });

  res.status(201).json({
    success: true,
    message: req.isHistoricalCorrection
      ? "Historical rice correction recorded. Original transaction preserved."
      : "Rice adjustment recorded. Original transaction preserved.",
    data: result,
  });
});

// export const updateResidentRiceStatusController = asyncHandler(
//   async (req, res) => {
//     const params = validate(cycleParamSchema, req.params);
//     const input = validate(riceStatusSchema, req.body);

//     const result = await updateResidentRiceStatus({
//       workspaceId: req.workspaceId,
//       cycleId: params.cycleId,
//       membershipId: req.params.membershipId,
//       actorUserId: req.user.id,
//       actorMembershipId: req.membership.id,
//       input,
//     });

//     res.status(201).json({
//       success: true,
//       message: "Resident rice status updated.",
//       data: result,
//     });
//   },
// );
