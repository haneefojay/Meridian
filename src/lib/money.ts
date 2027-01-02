import Decimal from 'decimal.js';

// Keep the v5 numeric storage format. Check the round trip before storing a
// typed amount so an imprecise Number conversion never changes the entry.
export function parseAmount(input: string, original?: number): number | null {
  const text = input.trim();
  if (original !== undefined && text === String(original)) return original;
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const amount = new Decimal(text);
  const value = amount.toNumber();
  if (!Number.isFinite(value) || value <= 0 || amount.decimalPlaces() > 2 ||
      amount.times(100).gt(Number.MAX_SAFE_INTEGER) || !amount.eq(value)) return null;
  return value;
}

export function sumAmounts(values: number[]) {
  return values.reduce((sum, value) => sum.plus(value), new Decimal(0)).toNumber();
}
