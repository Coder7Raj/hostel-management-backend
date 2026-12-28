import { asyncHandler } from "../../utils/async-handler.js";
import { HttpError } from "../../utils/http-error.js";

import {
  configureSettlementSchema,
  confirmSettlementSchema,
  cycleParamSchema,
  prepareSettlementSchema,
} from "./settlement.validation.js";

import {
  configureResidentSettlement,
  confirmResidentSettlement,
  listResidentSettlements,
  prepareResidentSettlement,
} from "./settlement.service.js";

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

function validateSettlementId(value) {
  const result =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    );

  if (!result) {
    throw new HttpError(400, "Invalid settlement ID.");
  }
}

export const listResidentSettlementsController = asyncHandler(
  async (req, res) => {
    const params = validate(cycleParamSchema, req.params);

    const data = await listResidentSettlements({
      workspaceId: req.workspaceId,
      cycleId: params.cycleId,
    });

    res.status(200).json({
      success: true,
      data,
    });
  },
);

export const prepareResidentSettlementController = asyncHandler(
  async (req, res) => {
    const params = validate(cycleParamSchema, req.params);
    const input = validate(prepareSettlementSchema, req.body);

    const data = await prepareResidentSettlement({
      workspaceId: req.workspaceId,
      cycleId: params.cycleId,
      membershipId: input.membershipId,
      actorUserId: req.user.id,
      actorMembershipId: req.membership.id,
    });

    res.status(201).json({
      success: true,
      message: "Resident settlement prepared.",
      data,
    });
  },
);

export const configureResidentSettlementController = asyncHandler(
  async (req, res) => {
    const params = validate(cycleParamSchema, req.params);
    validateSettlementId(req.params.settlementId);

    const input = validate(configureSettlementSchema, req.body);

    const data = await configureResidentSettlement({
      workspaceId: req.workspaceId,
      cycleId: params.cycleId,
      settlementId: req.params.settlementId,
      actorUserId: req.user.id,
      actorMembershipId: req.membership.id,
      input,
    });

    res.status(200).json({
      success: true,
      message: "Settlement configuration saved.",
      data,
    });
  },
);

export const confirmResidentSettlementController = asyncHandler(
  async (req, res) => {
    const params = validate(cycleParamSchema, req.params);
    validateSettlementId(req.params.settlementId);

    const input = validate(confirmSettlementSchema, req.body);

    const data = await confirmResidentSettlement({
      workspaceId: req.workspaceId,
      cycleId: params.cycleId,
      settlementId: req.params.settlementId,
      actorUserId: req.user.id,
      actorMembershipId: req.membership.id,
      input,
    });

    res.status(200).json({
      success: true,
      message: "Resident settlement completed successfully.",
      data,
    });
  },
);
