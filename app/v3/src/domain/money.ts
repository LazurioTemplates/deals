import { z } from "zod";
import type { Locale } from "../i18n/locale.ts";

/**
 * Money is counted in minor units of the currency (haléře for CZK, cents for
 * EUR) as safe integers, never as floating-point crowns: `139000` is
 * 1 390,00 Kč. Every product goes through BigInt and every division rounds
 * half up, so the same pipeline gives the same haléře on every machine.
 */
export const MAX_AMOUNT = 100_000_000_000_000; // one trillion crowns, in haléře

export const money = z
  .int()
  .min(0)
  .max(MAX_AMOUNT)
  .describe("An amount in minor units of the currency (haléře): 139000 = 1 390,00 Kč.");

/** A share in basis points, 0–10000: `2100` is 21 %, `1250` is 12,5 %. */
export const basisPoints = z
  .int()
  .min(0)
  .max(10_000)
  .describe("A share in basis points: 2100 = 21 %.");

/**
 * A quantity of a quote line: a positive number with at most three decimals
 * (`2`, `1.5`, `0.125`). Arithmetic converts it to thousandths first
 * (`quantityMilli`), so no total ever multiplies floating-point numbers.
 */
export const quantity = z
  .number()
  .positive()
  .max(1_000_000_000)
  .multipleOf(0.001, { message: "at most three decimals" })
  .describe("A quantity with at most three decimals: 1.5");

/** A quantity in whole thousandths: `1.5` → 1500. */
export function quantityMilli(value: number): bigint {
  return BigInt(Math.round(value * 1000));
}

/**
 * The total of a line in whole haléře: unit price × quantity, less a discount
 * in basis points, rounded half up once.
 */
export function lineAmount(unitPrice: number, qty: number, discountBp = 0): number {
  return safe(exactLineAmount(unitPrice, qty, discountBp));
}

/** The same total of any size, for checking it before it becomes a number. */
export function exactLineAmount(unitPrice: number, qty: number, discountBp = 0): bigint {
  const numerator = BigInt(unitPrice) * quantityMilli(qty) * BigInt(10_000 - discountBp);
  return roundDiv(numerator, 1000n * 10_000n);
}

/** A share of an amount in whole haléře, rounded half up: 21 % VAT of a total. */
export function shareOf(amount: number, bp: number): number {
  return safe(roundDiv(BigInt(amount) * BigInt(bp), 10_000n));
}

/** What share of a total an amount is, in basis points, rounded half up; 0 of 0. */
export function basisPointsOf(amount: number, total: number): number {
  if (total <= 0) return 0;
  return safe(roundDiv(BigInt(amount) * 10_000n, BigInt(total)));
}

/** A probability in whole percent, 0–100. */
export const probability = z.int().min(0).max(100).describe("A probability in whole percent.");

/**
 * Integer division rounded half up (half away from zero for a negative
 * numerator), never to the even neighbour: 5 / 10 → 1, 25 / 10 → 3.
 */
export function roundDiv(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new RangeError("the denominator must be positive");
  const negative = numerator < 0n;
  const absolute = negative ? -numerator : numerator;
  const rounded = (absolute * 2n + denominator) / (denominator * 2n);
  return negative ? -rounded : rounded;
}

/** A BigInt amount as a safe number; refuses anything beyond safe integers. */
export function safe(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < -BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("the amount is too large");
  }
  return Number(value);
}

/**
 * An amount weighted by a probability, kept exact as hundredths of a haléř
 * (`value × percent`): a sum of these is divided by 100 once, so the haléře
 * are rounded only in the total (`weightedTotal`).
 */
export function weightedHundredths(amount: number, percent: number): bigint {
  return BigInt(amount) * BigInt(percent);
}

/** A sum of weighted hundredths in whole haléře, rounded half up. */
export function weightedTotal(hundredths: bigint): number {
  return safe(roundDiv(hundredths, 100n));
}

/** The average of amounts in whole haléře, rounded half up; null for none. */
export function averageAmount(amounts: readonly number[]): number | null {
  if (amounts.length === 0) return null;
  const sum = amounts.reduce((acc, amount) => acc + BigInt(amount), 0n);
  return safe(roundDiv(sum, BigInt(amounts.length)));
}

/** The sum of amounts, exact; refuses a sum beyond safe integers. */
export function sumAmounts(amounts: readonly number[]): number {
  return safe(amounts.reduce((acc, amount) => acc + BigInt(amount), 0n));
}

/**
 * Parses a decimal number as people type it into an integer scaled by
 * `10^decimals`, without floating point. In English a comma groups
 * thousands and a dot is the decimal mark (`1,234.5`). In Czech a comma is
 * the decimal mark; a dot is one too when it is the only mark, and with both
 * the last one is (`1 234,5`, `1.234,5`, `12.5`). Spaces and non-breaking
 * spaces group thousands. A mark that groups must part thousands: `1,5` in
 * English is refused, never read as 15. Returns null for anything else or for
 * more decimals than allowed: `1 234,5` → 123450 for two decimals.
 */
export function parseScaled(input: string, decimals: number, locale: Locale = "cs"): number | null {
  let value = input
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(Kč|CZK|EUR|€)|(Kč|CZK|EUR|€|%)$/gi, "")
    .trim();
  if (value === "") return null;
  const negative = value.startsWith("-");
  if (negative || value.startsWith("+")) value = value.slice(1).trim();
  let separator: "," | "." | null = null;
  if (locale === "en") {
    separator = value.includes(".") ? "." : null;
    if (value.indexOf(".") !== value.lastIndexOf(".")) return null;
  } else {
    const lastComma = value.lastIndexOf(",");
    const lastDot = value.lastIndexOf(".");
    if (lastComma >= 0 && lastDot >= 0) separator = lastComma > lastDot ? "," : ".";
    else if (lastComma >= 0) separator = value.indexOf(",") === lastComma ? "," : null;
    else if (lastDot >= 0) separator = value.indexOf(".") === lastDot ? "." : null;
  }
  let whole = value;
  let fraction = "";
  if (separator) {
    const at = value.lastIndexOf(separator);
    whole = value.slice(0, at);
    fraction = value.slice(at + 1);
  }
  // The whole part: digits alone, or groups of three parted by one kind of mark.
  if (!/^(?:[0-9]*|[0-9]{1,3}([ ,.])[0-9]{3}(?:\1[0-9]{3})*)$/.test(whole)) return null;
  if (!/^[0-9]*$/.test(fraction)) return null;
  whole = whole.replace(/[ .,]/g, "");
  if (fraction.length > decimals) {
    if (/[^0]/.test(fraction.slice(decimals))) return null;
    fraction = fraction.slice(0, decimals);
  }
  const scaled =
    BigInt(whole || "0") * 10n ** BigInt(decimals) + BigInt(fraction.padEnd(decimals, "0") || "0");
  if (scaled > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return negative ? -Number(scaled) : Number(scaled);
}

/** `1 234,50` → 123450 haléřů; null when it is not an amount. */
export function parseMoney(input: string, locale: Locale = "cs"): number | null {
  return parseScaled(input, 2, locale);
}

const NBSP = " ";
const SYMBOLS: Record<string, string> = { CZK: "Kč", EUR: "€" };

/** `123450` → `1 234,50` in Czech (non-breaking spaces), `1,234.50` in English. */
export function formatAmount(amount: number, locale: Locale = "cs"): string {
  const negative = amount < 0;
  const absolute = BigInt(Math.abs(amount));
  const group = locale === "en" ? "," : NBSP;
  const whole = (absolute / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, group);
  const fraction = (absolute % 100n).toString().padStart(2, "0");
  return `${negative ? "−" : ""}${whole}${locale === "en" ? "." : ","}${fraction}`;
}

/** `123450` → `1 234,50 Kč` in Czech, `CZK 1,234.50` in English. */
export function formatMoney(amount: number, currency = "CZK", locale: Locale = "cs"): string {
  if (locale === "en") return `${currency}${NBSP}${formatAmount(amount, locale)}`;
  return `${formatAmount(amount, locale)}${NBSP}${SYMBOLS[currency] ?? currency}`;
}

/** Basis points as a percentage: `6000` → `60 %` in Czech, `60%` in English; `3333` → `33,33 %`. */
export function formatBasisPoints(basisPoints: number, locale: Locale = "cs"): string {
  const whole = Math.trunc(basisPoints / 100);
  const rest = Math.abs(basisPoints % 100);
  const number =
    rest === 0
      ? String(whole)
      : `${whole}${locale === "en" ? "." : ","}${String(rest).padStart(2, "0").replace(/0$/, "")}`;
  return locale === "en" ? `${number}%` : `${number}${NBSP}%`;
}
