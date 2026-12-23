/**
 * Money helpers — integer minor units (paise) ONLY.
 * The API accepts decimal *strings* ("1234.56") at the edge and converts to
 * BigInt paise immediately. Floats never touch a monetary code path.
 */

const PAISE_PER_UNIT = 100n;

/** Parse a user-entered decimal string like "2,500.50" -> 250050n. Throws on bad input. */
export function toPaise(input: string | number): bigint {
  if (typeof input === 'number') {
    // Reject floats from clients; force decimal strings at the API edge.
    if (!Number.isInteger(input)) throw new Error('Monetary input must be a decimal string');
    return BigInt(input) * PAISE_PER_UNIT;
  }
  const cleaned = String(input).replace(/[,\s₹]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) throw new Error(`Invalid amount: ${input}`);
  const [whole, frac = ''] = cleaned.split('.');
  const fracPadded = (frac + '00').slice(0, 2);
  return BigInt(whole) * PAISE_PER_UNIT + BigInt(fracPadded);
}

/** 250050n -> "2500.50" (server-side rendering / exports). */
export function fromPaise(paise: bigint): string {
  const sign = paise < 0n ? '-' : '';
  const abs = paise < 0n ? -paise : paise;
  return `${sign}${abs / PAISE_PER_UNIT}.${(abs % PAISE_PER_UNIT).toString().padStart(2, '0')}`;
}

/** Percentage of spent/budget * 100, rounded, integer math (0..n). */
export function percentOf(spent: bigint, budget: bigint): number {
  if (budget === 0n) return 0;
  return Number((spent * 100n) / budget);
}

/** Serialize BigInt fields in API responses as strings (JSON has no BigInt). */
export function serializeMoney<T>(obj: T): T {
  return JSON.parse(
    JSON.stringify(obj, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)),
  );
}
