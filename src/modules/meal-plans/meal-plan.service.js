import { prisma } from "../../database/prisma.js";
import { HttpError } from "../../utils/http-error.js";

import { createNotifications } from "../notifications/notification.service.js";
import {
  assertBeforeCutoff,
  assertDateInsideCycle,
  getMembershipEligibility,
  getPlanValues,
  parseDhakaDate,
  serializeMealPlan,
} from "./meal-plan.utils.js";

const mealInclude = {
  membership: {
    select: {
      id: true,
      status: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  },
};

async function getCycle(tx, workspaceId, cycleId) {
  const cycle = await tx.monthlyCycle.findFirst({
    where: {
      id: cycleId,
      workspaceId,
    },
  });

  if (!cycle) {
    throw new HttpError(404, "Monthly cycle not found.");
  }

  return cycle;
}

function assertCycleOpen(cycle) {
  if (cycle.status !== "OPEN") {
    throw new HttpError(
      409,
      "Meal plans can only be managed while the monthly cycle is OPEN.",
    );
  }
}

function assertCompleteEligibleSet(plans, eligible) {
  const plannedIds = new Set(plans.map((plan) => plan.membershipId));
  const eligibleIds = new Set(eligible.map((membership) => membership.id));

  if (
    plannedIds.size !== eligibleIds.size ||
    [...eligibleIds].some((id) => !plannedIds.has(id))
  ) {
    throw new HttpError(
      409,
      "Every eligible resident must have exactly one meal plan.",
    );
  }
}

async function getEligibleMemberships(tx, workspaceId, date) {
  const memberships = await tx.membership.findMany({
    where: {
      workspaceId,
      status: {
        in: ["ACTIVE", "LEFT"],
      },
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  });

  return memberships.filter((membership) =>
    getMembershipEligibility(membership, date),
  );
}

function getSnapshot(plan) {
  if (!plan) return null;

  return {
    category: plan.category,
    breakfast: plan.breakfast,
    lunch: plan.lunch,
    dinner: plan.dinner,
    fde: plan.fde.toString(),
    status: plan.status,
  };
}

async function createAudit(
  tx,
  {
    workspaceId,
    membershipId,
    actorUserId,
    action,
    entityId,
    oldValues,
    newValues,
    reason,
  },
) {
  await tx.auditLog.create({
    data: {
      workspaceId,
      membershipId,
      actorUserId,
      action,
      entityType: "MEAL_PLAN",
      entityId,
      oldValues: oldValues ?? undefined,
      newValues: newValues ?? undefined,
      reason: reason ?? undefined,
    },
  });
}

export async function getDailyMealPlans({ workspaceId, cycleId, dateString }) {
  const date = parseDhakaDate(dateString);

  const cycle = await getCycle(prisma, workspaceId, cycleId);
  assertDateInsideCycle(date, cycle);

  const memberships = await getEligibleMemberships(prisma, workspaceId, date);

  const plans = await prisma.mealPlan.findMany({
    where: {
      workspaceId,
      cycleId,
      mealDate: date,
    },
    include: mealInclude,
    orderBy: {
      membership: {
        user: {
          name: "asc",
        },
      },
    },
  });

  const planMap = new Map(plans.map((plan) => [plan.membershipId, plan]));

  const result = memberships.map((membership) => {
    const plan = planMap.get(membership.id);

    return {
      membershipId: membership.id,
      resident: membership.user,
      eligible: true,
      mealPlan: plan ? serializeMealPlan(plan) : null,
    };
  });

  return {
    cycleId,
    date: dateString,
    cycleStatus: cycle.status,
    totalEligibleResidents: memberships.length,
    assignedCount: plans.length,
    unassignedCount: memberships.length - plans.length,
    plans: result,
  };
}

export async function saveDailyMealPlans({
  workspaceId,
  cycleId,
  dateString,
  plans,
  actorUserId,
  correctionReason,
}) {
  const mealDate = parseDhakaDate(dateString);
  const now = new Date();

  return prisma.$transaction(
    async (tx) => {
      const cycle = await getCycle(tx, workspaceId, cycleId);
      assertCycleOpen(cycle);
      assertDateInsideCycle(mealDate, cycle);

      const eligibleMemberships = await getEligibleMemberships(
        tx,
        workspaceId,
        mealDate,
      );

      const eligibleMap = new Map(
        eligibleMemberships.map((membership) => [membership.id, membership]),
      );

      for (const item of plans) {
        if (!eligibleMap.has(item.membershipId)) {
          throw new HttpError(
            400,
            `Membership ${item.membershipId} is not eligible for this meal date.`,
          );
        }
      }

      const existingPlans = await tx.mealPlan.findMany({
        where: {
          workspaceId,
          cycleId,
          mealDate,
          membershipId: {
            in: plans.map((item) => item.membershipId),
          },
        },
      });

      const existingMap = new Map(
        existingPlans.map((plan) => [plan.membershipId, plan]),
      );

      const late = now >= new Date(mealDate.getTime() - 2 * 60 * 60 * 1000);

      if (late) {
        if (!correctionReason || correctionReason.trim().length < 5) {
          throw new HttpError(
            409,
            "Late meal-plan corrections require a reason of at least 5 characters.",
          );
        }
      }

      const results = [];

      for (const item of plans) {
        const values = getPlanValues(item.category);
        const existing = existingMap.get(item.membershipId);

        if (existing?.status === "LOCKED") {
          throw new HttpError(409, "A locked meal plan cannot be modified.");
        }

        if (late && !existing) {
          throw new HttpError(
            409,
            "A late correction cannot create a new meal plan. Create the original plan before the cutoff.",
          );
        }

        if (late && existing?.status !== "PUBLISHED") {
          throw new HttpError(
            409,
            "Only published meal plans can receive late corrections.",
          );
        }

        const oldValues = getSnapshot(existing);

        const data = {
          category: item.category,
          breakfast: values.breakfast,
          lunch: values.lunch,
          dinner: values.dinner,
          fde: values.fde,
          status: late ? "PUBLISHED" : "DRAFT",
          ...(late
            ? {
                correctionReason: correctionReason.trim(),
                correctedAt: now,
                correctedById: actorUserId,
              }
            : {}),
        };

        const saved = await tx.mealPlan.upsert({
          where: {
            membershipId_mealDate: {
              membershipId: item.membershipId,
              mealDate,
            },
          },
          create: {
            workspaceId,
            cycleId,
            membershipId: item.membershipId,
            mealDate,
            ...data,
            createdById: actorUserId,
          },
          update: data,
          include: mealInclude,
        });

        await createAudit(tx, {
          workspaceId,
          membershipId: item.membershipId,
          actorUserId,
          action: existing ? "UPDATE" : "CREATE",
          entityId: saved.id,
          oldValues,
          newValues: getSnapshot(saved),
          reason: late ? correctionReason.trim() : undefined,
        });

        results.push(serializeMealPlan(saved));
      }

      return {
        date: dateString,
        savedCount: results.length,
        lateCorrection: late,
        plans: results,
      };
    },
    {
      isolationLevel: "Serializable",
    },
  );
}

export async function reviewDailyMealPlans({
  workspaceId,
  cycleId,
  dateString,
  actorUserId,
}) {
  const mealDate = parseDhakaDate(dateString);

  return prisma.$transaction(async (tx) => {
    const cycle = await getCycle(tx, workspaceId, cycleId);
    assertCycleOpen(cycle);

    assertDateInsideCycle(mealDate, cycle);
    assertBeforeCutoff(mealDate);

    const eligible = await getEligibleMemberships(tx, workspaceId, mealDate);

    const plans = await tx.mealPlan.findMany({
      where: {
        workspaceId,
        cycleId,
        mealDate,
      },
    });

    assertCompleteEligibleSet(plans, eligible);

    if (eligible.length === 0) {
      throw new HttpError(409, "There are no eligible residents.");
    }

    if (plans.length !== eligible.length) {
      throw new HttpError(
        409,
        "Every eligible resident must have a meal plan before review.",
      );
    }

    if (plans.some((plan) => plan.status !== "DRAFT")) {
      throw new HttpError(
        409,
        "All meal plans must be in DRAFT status before review.",
      );
    }

    await tx.mealPlan.updateMany({
      where: {
        workspaceId,
        cycleId,
        mealDate,
        status: "DRAFT",
      },
      data: {
        status: "REVIEW",
      },
    });

    await createAudit(tx, {
      workspaceId,
      actorUserId,
      action: "UPDATE",
      entityId: dateString,
      newValues: {
        date: dateString,
        status: "REVIEW",
        totalPlans: plans.length,
      },
    });

    return {
      date: dateString,
      status: "REVIEW",
      totalPlans: plans.length,
    };
  });
}

export async function publishDailyMealPlans({
  workspaceId,
  cycleId,
  dateString,
  actorUserId,
}) {
  const mealDate = parseDhakaDate(dateString);

  return prisma.$transaction(async (tx) => {
    const cycle = await getCycle(tx, workspaceId, cycleId);
    assertCycleOpen(cycle);

    assertDateInsideCycle(mealDate, cycle);
    assertBeforeCutoff(mealDate);

    const eligible = await getEligibleMemberships(tx, workspaceId, mealDate);

    const plans = await tx.mealPlan.findMany({
      where: {
        workspaceId,
        cycleId,
        mealDate,
      },
    });

    assertCompleteEligibleSet(plans, eligible);

    if (plans.length !== eligible.length || eligible.length === 0) {
      throw new HttpError(
        409,
        "All eligible residents must have meal plans before publication.",
      );
    }

    if (plans.some((plan) => plan.status !== "REVIEW")) {
      throw new HttpError(
        409,
        "All meal plans must be in REVIEW status before publication.",
      );
    }

    const publishedAt = new Date();

    await tx.mealPlan.updateMany({
      where: {
        workspaceId,
        cycleId,
        mealDate,
        status: "REVIEW",
      },
      data: {
        status: "PUBLISHED",
        publishedAt,
        publishedById: actorUserId,
      },
    });

    await createAudit(tx, {
      workspaceId,
      actorUserId,
      action: "PUBLISH",
      entityId: dateString,
      newValues: {
        date: dateString,
        status: "PUBLISHED",
        totalPlans: plans.length,
      },
    });

    await createNotifications({
      tx,
      workspaceId,
      membershipIds: eligible.map((membership) => membership.id),
      title: "Daily meal plans published",
      message: `Your meal plan for ${dateString} has been published and is now confirmed.`,
    });

    return {
      date: dateString,
      status: "PUBLISHED",
      publishedAt,
      totalPlans: plans.length,
    };
  });
}

export async function lockDailyMealPlans({
  workspaceId,
  cycleId,
  dateString,
  actorUserId,
}) {
  const mealDate = parseDhakaDate(dateString);

  return prisma.$transaction(async (tx) => {
    const cycle = await getCycle(tx, workspaceId, cycleId);
    assertDateInsideCycle(mealDate, cycle);

    const nextDay = new Date(mealDate.getTime() + 24 * 60 * 60 * 1000);

    if (new Date() < nextDay) {
      throw new HttpError(
        409,
        "Meal plans can only be locked after the meal date has ended in Bangladesh.",
      );
    }

    const plans = await tx.mealPlan.findMany({
      where: {
        workspaceId,
        cycleId,
        mealDate,
      },
    });

    if (!plans.length) {
      throw new HttpError(404, "No meal plans found for this date.");
    }

    if (plans.some((plan) => plan.status !== "PUBLISHED")) {
      throw new HttpError(
        409,
        "All meal plans must be PUBLISHED before they can be locked.",
      );
    }

    await tx.mealPlan.updateMany({
      where: {
        workspaceId,
        cycleId,
        mealDate,
        status: "PUBLISHED",
      },
      data: {
        status: "LOCKED",
      },
    });

    await createAudit(tx, {
      workspaceId,
      actorUserId,
      action: "LOCK",
      entityId: dateString,
      newValues: {
        date: dateString,
        status: "LOCKED",
        totalPlans: plans.length,
      },
    });

    return {
      date: dateString,
      status: "LOCKED",
      totalPlans: plans.length,
    };
  });
}

export async function correctHistoricalMealPlans({
  workspaceId,
  cycleId,
  dateString,
  plans,
  actorUserId,
  actorMembershipId,
  correctionReason,
}) {
  const mealDate = parseDhakaDate(dateString);
  const reason = correctionReason?.trim();

  if (!reason || reason.length < 5) {
    throw new HttpError(
      400,
      "Historical corrections require a reason of at least 5 characters.",
    );
  }

  if (!plans?.length) {
    throw new HttpError(400, "At least one meal plan correction is required.");
  }

  return prisma.$transaction(
    async (tx) => {
      const cycle = await getCycle(tx, workspaceId, cycleId);

      if (cycle.status !== "REOPENED") {
        throw new HttpError(
          409,
          "Historical corrections require a REOPENED monthly cycle.",
        );
      }

      assertDateInsideCycle(mealDate, cycle);

      const eligibleMemberships = await getEligibleMemberships(
        tx,
        workspaceId,
        mealDate,
      );

      const eligibleIds = new Set(
        eligibleMemberships.map((membership) => membership.id),
      );

      const results = [];

      for (const item of plans) {
        if (!eligibleIds.has(item.membershipId)) {
          throw new HttpError(
            400,
            `Membership ${item.membershipId} was not eligible on this date.`,
          );
        }

        const existing = await tx.mealPlan.findFirst({
          where: {
            workspaceId,
            cycleId,
            membershipId: item.membershipId,
            mealDate,
          },
        });

        if (!existing) {
          throw new HttpError(
            404,
            `Original meal plan not found for membership ${item.membershipId}.`,
          );
        }

        if (!["PUBLISHED", "LOCKED"].includes(existing.status)) {
          throw new HttpError(
            409,
            "Only PUBLISHED or LOCKED meal plans can receive historical corrections.",
          );
        }

        const values = getPlanValues(item.category);
        const oldValues = getSnapshot(existing);

        const updated = await tx.mealPlan.update({
          where: { id: existing.id },
          data: {
            category: item.category,
            breakfast: values.breakfast,
            lunch: values.lunch,
            dinner: values.dinner,
            fde: values.fde,
            correctionReason: reason,
            correctedAt: new Date(),
            correctedById: actorUserId,
          },
          include: mealInclude,
        });

        await createAudit(tx, {
          workspaceId,
          membershipId: item.membershipId,
          actorUserId,
          action: "ADJUST",
          entityId: existing.id,
          oldValues,
          newValues: {
            ...getSnapshot(updated),
            historicalCorrection: true,
            riceLedgerAutomaticallyChanged: false,
          },
          reason,
        });

        results.push(serializeMealPlan(updated));
      }

      return {
        date: dateString,
        cycleStatus: cycle.status,
        correctedCount: results.length,
        reason,
        plans: results,
      };
    },
    {
      isolationLevel: "Serializable",
    },
  );
}
