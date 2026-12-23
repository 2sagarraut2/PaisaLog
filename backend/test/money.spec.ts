import { toPaise, fromPaise, percentOf } from '../src/common/money';

describe('money (integer paise — no floats ever)', () => {
  it('parses decimal strings to exact paise', () => {
    expect(toPaise('10000')).toBe(1000000n);
    expect(toPaise('45.50')).toBe(4550n);
    expect(toPaise('0.01')).toBe(1n);
    expect(toPaise('2,500.50')).toBe(250050n);
    expect(toPaise('₹99.99')).toBe(9999n);
  });

  it('rejects malformed or over-precise amounts', () => {
    expect(() => toPaise('10.999')).toThrow();
    expect(() => toPaise('-5')).toThrow();
    expect(() => toPaise('abc')).toThrow();
    expect(() => toPaise('')).toThrow();
  });

  it('round-trips through formatting', () => {
    const cases: [string, string][] = [['0.01', '0.01'], ['123.45', '123.45'], ['1000000', '1000000.00'], ['9999999.99', '9999999.99']];
    for (const [raw, normalized] of cases) {
      expect(fromPaise(toPaise(raw))).toBe(normalized);
    }
  });

  it('adds and subtracts exactly (no float drift)', () => {
    const oneThird = 33n; // 0.33
    let sum = 0n;
    for (let i = 0; i < 3; i++) sum += oneThird;
    expect(sum).toBe(99n); // not 0.9999999999999999
  });

  it('computes integer percentages', () => {
    expect(percentOf(7500n, 10000n)).toBe(75);
    expect(percentOf(0n, 10000n)).toBe(0);
    expect(percentOf(150n, 0n)).toBe(0);
  });

  it('handles the 2^53 boundary that would break float arithmetic', () => {
    const huge = '90071992547409.93'; // > Number.MAX_SAFE_INTEGER in paise
    const p = toPaise(huge);
    expect(p).toBe(9007199254740993n);
    expect(p + 1n).toBe(9007199254740994n); // exact — a float would lose this
    expect(fromPaise(p)).toBe(huge);
  });
});
