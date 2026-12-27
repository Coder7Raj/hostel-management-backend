import { HttpError } from "../../utils/http-error.js";
import {
  parseDhakaDate,
  toDhakaDateString,
} from "../meal-plans/meal-plan.utils.js";

export function toPaisa(value) {
  const normalized = String(value);

  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) {
    throw new HttpError(400, "Invalid monetary amount.");
  }

  const negative = normalized.startsWith("-");
  const unsigned = negative ? normalized.slice(1) : normalized;
  const [whole, fraction = ""] = unsigned.split(".");
  const paisa = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));

  return negative ? -paisa : paisa;
}

export function fromPaisa(paisa) {
  const negative = paisa < 0n;
  const absolute = negative ? -paisa : paisa;
  const whole = absolute / 100n;
  const fraction = String(absolute % 100n).padStart(2, "0");

  return `${negative ? "-" : ""}${whole}.${fraction}`;
}

export function parseFinanceDate(value) {
  return parseDhakaDate(value);
}

export function assertDateInsideCycle(date, cycle) {
  const dateString = toDhakaDateString(date);
  const startString = toDhakaDateString(cycle.startsAt);
  const endString = toDhakaDateString(cycle.endsAt);

  if (dateString < startString || dateString > endString) {
    throw new HttpError(400, "Transaction date is outside this monthly cycle.");
  }
}

export function serializeMoneyTransaction(transaction) {
  return {
    ...transaction,
    signedAmount: transaction.signedAmount.toString(),
    transactionDate: toDhakaDateString(transaction.transactionDate),
  };
}

export function serializeMarketEntry(entry) {
  return {
    ...entry,
    amount: entry.amount.toString(),
    purchaseDate: toDhakaDateString(entry.purchaseDate),
  };
}
