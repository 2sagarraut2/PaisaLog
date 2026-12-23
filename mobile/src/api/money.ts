/**
 * Client-side mirror of the backend's decimal-string -> paise parser.
 * Money is only ever a BigInt of minor units in app code.
 */
export function toPaise(input: string): bigint | null {
  const cleaned = (input ?? '').replace(/[,\s₹]/g, '');
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ''] = cleaned.split('.');
  return BigInt(whole) * 100n + BigInt((frac + '00').slice(0, 2));
}
