import { HttpError } from "../../utils/http-error.js";

export const MEAL_PLANS = {
  FULL_PLAN_1: {
    breakfast: true,
    lunch: true,
    dinner: true,
    fde: "1.00",
  },
  FULL_PLAN_2: {
    breakfast: false,
    lunch: true,
    dinner: true,
    fde: "1.00",
  },
  HALF_PLAN_1: {
    breakfast: false,
    lunch: true,
    dinner: false,
    fde: "0.50",
  },
  HALF_PLAN_2: {
    breakfast: false,
    lunch: false,
    dinner: true,
    fde: "0.50",
  },
  OFF: {
    breakfast: false,
    lunch: false,
    dinner: false,
    fde: "0.00",
  },
};

export function parseDhakaDate(dateString) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
    throw new HttpError(400, "Invalid date. Use YYYY-MM-DD.");
  }

  const [year, month, day] = dateString.split("-").map(Number);

  const check = new Date(Date.UTC(year, month - 1, day));

  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new HttpError(400, "Invalid calendar date.");
  }

  // Midnight in Bangladesh (UTC+6).
  return new Date(Date.UTC(year, month - 1, day) - 6 * 60 * 60 * 1000);
}

export function toDhakaDateString(value) {
  if (!value) return null;

  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}

export function getCutoffForMealDate(mealDate) {
  // Previous calendar day at 10:00 PM Bangladesh time.
  return new Date(mealDate.getTime() - 2 * 60 * 60 * 1000);
}

export function assertBeforeCutoff(mealDate, now = new Date()) {
  const cutoff = getCutoffForMealDate(mealDate);

  if (now >= cutoff) {
    throw new HttpError(
      409,
      "The 10:00 PM Bangladesh cutoff has passed. A late correction reason is required.",
    );
  }
}

export function assertDateInsideCycle(date, cycle) {
  const dateString = toDhakaDateString(date);
  const startString = toDhakaDateString(cycle.startsAt);
  const endString = toDhakaDateString(cycle.endsAt);

  if (dateString < startString || dateString > endString) {
    throw new HttpError(400, "Meal date is outside this monthly cycle.");
  }
}

export function getMembershipEligibility(membership, date) {
  const dateString = toDhakaDateString(date);

  const firstMeal = toDhakaDateString(
    membership.firstMealDate || membership.officialJoiningDate,
  );

  const lastMeal = toDhakaDateString(
    membership.lastMealDate || membership.officialLeavingDate,
  );

  if (firstMeal && dateString < firstMeal) return false;
  if (lastMeal && dateString > lastMeal) return false;

  return (
    membership.status === "ACTIVE" ||
    (membership.status === "LEFT" && Boolean(lastMeal))
  );
}

export function getPlanValues(category) {
  const plan = MEAL_PLANS[category];

  if (!plan) {
    throw new HttpError(400, "Invalid meal plan category.");
  }

  return plan;
}

export function serializeMealPlan(plan) {
  return {
    ...plan,
    fde: plan.fde.toString(),
    mealDate: toDhakaDateString(plan.mealDate),
  };
}
