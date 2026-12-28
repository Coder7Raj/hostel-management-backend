import { HttpError } from "../../utils/http-error.js";

export function parseRiceDate(value) {
  const date = new Date(`${value}T00:00:00+06:00`);

  if (Number.isNaN(date.getTime())) {
    throw new HttpError(400, "Invalid transaction date.");
  }

  return date;
}

export function dateToDhakaString(date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function assertDateInsideCycle(date, cycle) {
  const dateString = dateToDhakaString(date);
  const startString = dateToDhakaString(cycle.startsAt);
  const endString = dateToDhakaString(cycle.endsAt);

  // Monthly cycle endsAt is treated as exclusive.
  if (dateString < startString || dateString >= endString) {
    throw new HttpError(400, "Transaction date is outside this monthly cycle.");
  }
}

export function toHundredths(value) {
  const [whole, fraction = ""] = String(value).split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2));
}

export function fromHundredths(value) {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = absolute / 100n;
  const fraction = String(absolute % 100n).padStart(2, "0");

  return `${negative ? "-" : ""}${whole}.${fraction}`;
}

export function kgToBowls(kg) {
  return (Number(kg) * 4).toFixed(2);
}

export function serializeRiceTransaction(transaction) {
  return {
    ...transaction,
    signedBowls: String(transaction.signedBowls),
    depositKg:
      transaction.depositKg == null ? null : String(transaction.depositKg),
    plannedBowls:
      transaction.plannedBowls == null
        ? null
        : String(transaction.plannedBowls),
    actualBowls:
      transaction.actualBowls == null ? null : String(transaction.actualBowls),
    transactionDate: dateToDhakaString(transaction.transactionDate),
  };
}

export function getPlannedBowls(session, mealPlan) {
  const sessionEnabled = {
    BREAKFAST: mealPlan.breakfast,
    LUNCH: mealPlan.lunch,
    DINNER: mealPlan.dinner,
  }[session];

  if (!sessionEnabled) return "0.00";

  const defaults = {
    BREAKFAST: "0.50",
    LUNCH: "1.00",
    DINNER: "1.00",
  };

  return defaults[session];
}
