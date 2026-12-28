const MONEY_SCALE = 100n;
const FDE_SCALE = 100n;
const RATE_SCALE = 10000n;
const RICE_SCALE = 100n;

function toScaled(value, scale) {
  const text = String(value ?? "0").trim();
  const negative = text.startsWith("-");
  const unsigned = negative ? text.slice(1) : text;

  const [whole = "0", fraction = ""] = unsigned.split(".");
  const digits = scale.toString().length - 1;

  const paddedFraction = fraction.padEnd(digits, "0").slice(0, digits);

  const result = BigInt(whole || "0") * scale + BigInt(paddedFraction || "0");

  return negative ? -result : result;
}

function fromScaled(value, scale) {
  const negative = value < 0n;
  const absolute = negative ? -value : value;

  const whole = absolute / scale;
  const fraction = absolute % scale;
  const digits = scale.toString().length - 1;

  return `${negative ? "-" : ""}${whole}.${fraction
    .toString()
    .padStart(digits, "0")}`;
}

export const toPaisa = (value) => toScaled(value, MONEY_SCALE);
export const fromPaisa = (value) => fromScaled(value, MONEY_SCALE);

export const toFdeUnits = (value) => toScaled(value, FDE_SCALE);
export const fromFdeUnits = (value) => fromScaled(value, FDE_SCALE);

export const toRiceUnits = (value) => toScaled(value, RICE_SCALE);
export const fromRiceUnits = (value) => fromScaled(value, RICE_SCALE);

export const fromRateUnits = (value) => fromScaled(value, RATE_SCALE);

export function roundDivide(numerator, denominator) {
  if (denominator <= 0n) return 0n;

  return (numerator + denominator / 2n) / denominator;
}

/**
 * Allocates market expenses among residents according to their FDE.
 * Any rounding remainder is distributed by largest fractional remainder.
 * The allocated total always equals the original market expense.
 */
export function allocateMealCosts(totalPaisa, residentFdeMap) {
  const totalFde = [...residentFdeMap.values()].reduce(
    (sum, value) => sum + value,
    0n,
  );

  const result = new Map();

  for (const membershipId of residentFdeMap.keys()) {
    result.set(membershipId, 0n);
  }

  if (totalFde <= 0n || totalPaisa <= 0n) {
    return {
      totalFde,
      allocations: result,
    };
  }

  const remainders = [];
  let allocated = 0n;

  for (const [membershipId, fde] of residentFdeMap.entries()) {
    const numerator = totalPaisa * fde;
    const amount = numerator / totalFde;
    const remainder = numerator % totalFde;

    result.set(membershipId, amount);
    allocated += amount;

    remainders.push({
      membershipId,
      remainder,
    });
  }

  let remaining = totalPaisa - allocated;

  remainders.sort((a, b) => {
    if (a.remainder === b.remainder) return 0;
    return a.remainder > b.remainder ? -1 : 1;
  });

  for (const item of remainders) {
    if (remaining <= 0n) break;

    result.set(item.membershipId, result.get(item.membershipId) + 1n);

    remaining -= 1n;
  }

  return {
    totalFde,
    allocations: result,
  };
}

export function getDhakaDateKey(date) {
  const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

  return new Date(date.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}

export function isMembershipEligibleOnDate(membership, date) {
  const joiningDate =
    membership.firstMealDate ??
    membership.officialJoiningDate ??
    membership.joinedAt ??
    membership.createdAt;

  const leavingDate =
    membership.lastMealDate ??
    membership.officialLeavingDate ??
    membership.leftAt;

  const target = getDhakaDateKey(date);

  if (target < getDhakaDateKey(joiningDate)) {
    return false;
  }

  if (leavingDate && target > getDhakaDateKey(leavingDate)) {
    return false;
  }

  return true;
}
