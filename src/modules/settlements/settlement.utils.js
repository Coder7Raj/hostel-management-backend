import { HttpError } from "../../utils/http-error.js";

export function parseSettlementDate(value) {
  const date = new Date(`${value}T00:00:00+06:00`);

  if (Number.isNaN(date.getTime())) {
    throw new HttpError(400, "Invalid settlement date.");
  }

  return date;
}

export function toMinorUnits(value) {
  const text = String(value);
  const negative = text.startsWith("-");
  const normalized = negative ? text.slice(1) : text;
  const [whole, fraction = ""] = normalized.split(".");
  const amount =
    BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2));

  return negative ? -amount : amount;
}

export function fromMinorUnits(value) {
  const negative = value < 0n;
  const absolute = negative ? -value : value;

  return `${negative ? "-" : ""}${absolute / 100n}.${String(
    absolute % 100n,
  ).padStart(2, "0")}`;
}

export function toBowlUnits(value) {
  const text = String(value);
  const negative = text.startsWith("-");
  const normalized = negative ? text.slice(1) : text;
  const [whole, fraction = ""] = normalized.split(".");
  const amount =
    BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2));

  return negative ? -amount : amount;
}

export function fromBowlUnits(value) {
  const negative = value < 0n;
  const absolute = negative ? -value : value;

  return `${negative ? "-" : ""}${absolute / 100n}.${String(
    absolute % 100n,
  ).padStart(2, "0")}`;
}

export function roundMoney(value) {
  return (Math.round((value + Number.EPSILON) * 100) / 100).toFixed(2);
}

export function serializeSettlement(settlement) {
  return {
    ...settlement,
    moneyBalance: String(settlement.moneyBalance),
    riceBalanceBowls: String(settlement.riceBalanceBowls),
    riceQuantityKg:
      settlement.riceQuantityKg == null
        ? null
        : String(settlement.riceQuantityKg),
    ricePricePerKg:
      settlement.ricePricePerKg == null
        ? null
        : String(settlement.ricePricePerKg),
    riceCashAmount:
      settlement.riceCashAmount == null
        ? null
        : String(settlement.riceCashAmount),
    moneySettledAmount:
      settlement.moneySettledAmount == null
        ? null
        : String(settlement.moneySettledAmount),
    riceSettledBowls:
      settlement.riceSettledBowls == null
        ? null
        : String(settlement.riceSettledBowls),
  };
}
