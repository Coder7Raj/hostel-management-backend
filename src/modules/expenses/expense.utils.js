import { HttpError } from "../../utils/http-error.js";
import {
  parseDhakaDate,
  toDhakaDateString,
} from "../meal-plans/meal-plan.utils.js";

export function toPaisa(value) {
  const normalized = String(value);

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    throw new HttpError(400, "Invalid monetary amount.");
  }

  const [whole, fraction = ""] = normalized.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

export function fromPaisa(paisa) {
  const negative = paisa < 0n;
  const absolute = negative ? -paisa : paisa;

  const whole = absolute / 100n;
  const fraction = String(absolute % 100n).padStart(2, "0");

  return `${negative ? "-" : ""}${whole}.${fraction}`;
}

export function parseExpenseDate(value) {
  return parseDhakaDate(value);
}

export function assertExpenseDateInsideCycle(date, cycle) {
  const dateString = toDhakaDateString(date);
  const startString = toDhakaDateString(cycle.startsAt);
  const endString = toDhakaDateString(cycle.endsAt);

  if (dateString < startString || dateString > endString) {
    throw new HttpError(400, "Expense date is outside this monthly cycle.");
  }
}

export function allocatePaisaEqually(totalPaisa, membershipIds) {
  if (!membershipIds.length) {
    throw new HttpError(409, "No eligible residents found for this expense.");
  }

  const sortedIds = [...membershipIds].sort();
  const count = BigInt(sortedIds.length);
  const baseShare = totalPaisa / count;
  const remainder = totalPaisa % count;

  return sortedIds.map((membershipId, index) => {
    const extraPaisa = BigInt(index) < remainder ? 1n : 0n;
    const amount = baseShare + extraPaisa;

    return {
      membershipId,
      amount: fromPaisa(amount),
    };
  });
}

export function serializeExpense(expense) {
  return {
    ...expense,
    totalAmount: expense.totalAmount.toString(),
    expenseDate: toDhakaDateString(expense.expenseDate),
    allocations: expense.allocations?.map((allocation) => ({
      ...allocation,
      amount: allocation.amount.toString(),
    })),
  };
}
