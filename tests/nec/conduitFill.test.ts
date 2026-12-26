import { describe, expect, it } from 'vitest';
import {
  applyNote7Rounding,
  calculateConduitFill,
  maxSameSizeConductors,
  recommendMinConduitSize,
} from '../../src/lib/nec/conduitFill';
import type { WireSize } from '../../src/lib/nec/schema';

describe('Conduit fill engine (Ch.9 Table 1/4/5 & Annex C cross-checks)', () => {
  it('matches NEC Annex C Table C.1 (EMT + THHN) for standard trade sizes', () => {
    const expectedC1: Partial<Record<WireSize, Record<string, number>>> = {
      '14': { '1/2': 12, '3/4': 22, '1': 35, '1-1/4': 61, '1-1/2': 84, '2': 138 },
      '12': { '1/2': 9, '3/4': 16, '1': 26, '1-1/4': 45, '1-1/2': 61, '2': 101 },
      '10': { '1/2': 5, '3/4': 10, '1': 16, '1-1/4': 28, '1-1/2': 38, '2': 63 },
      '8': { '1/2': 3, '3/4': 6, '1': 9, '1-1/4': 16, '1-1/2': 22, '2': 36 },
      '6': { '1/2': 2, '3/4': 4, '1': 7, '1-1/4': 12, '1-1/2': 16, '2': 26 },
      '4': { '1/2': 1, '3/4': 2, '1': 4, '1-1/4': 7, '1-1/2': 10, '2': 16 },
      '2': { '1/2': 1, '3/4': 1, '1': 3, '1-1/4': 5, '1-1/2': 7, '2': 11 },
      '1/0': { '1/2': 1, '3/4': 1, '1': 1, '1-1/4': 3, '1-1/2': 4, '2': 7 },
      '4/0': { '1/2': 0, '3/4': 1, '1': 1, '1-1/4': 1, '1-1/2': 2, '2': 4 },
    };

    for (const [wire, trades] of Object.entries(expectedC1)) {
      if (!trades) continue;
      for (const [trade, expectedMax] of Object.entries(trades)) {
        const res = maxSameSizeConductors('EMT', trade, wire as WireSize);
        expect(
          res.maxCount,
          `EMT ${trade}" + ${wire} AWG THHN: got ${res.maxCount} (raw ${res.rawRatio.toFixed(3)}), expected ${expectedMax}`,
        ).toBe(expectedMax);
      }
    }
  });

  it('matches verified Annex C Table C.10 (PVC40) and Table C.8 (RMC) checkpoints', () => {
    expect(maxSameSizeConductors('PVC40', '1/2', '12').maxCount).toBe(8);
    expect(maxSameSizeConductors('PVC40', '3/4', '12').maxCount).toBe(15);
    expect(maxSameSizeConductors('PVC40', '1', '12').maxCount).toBe(25);
    expect(maxSameSizeConductors('RMC', '1/2', '12').maxCount).toBe(9);
    expect(maxSameSizeConductors('RMC', '3/4', '12').maxCount).toBe(16);
    expect(maxSameSizeConductors('RMC', '1-1/2', '12').maxCount).toBe(62);
    expect(maxSameSizeConductors('RMC', '2', '12').maxCount).toBe(102);
  });

  it('applies NEC Ch.9 Note 7 rounding boundary strictly at 0.8', () => {
    expect(applyNote7Rounding(25.79)).toBe(25);
    expect(applyNote7Rounding(25.8)).toBe(26);
    expect(applyNote7Rounding(9.14)).toBe(9);
    expect(applyNote7Rounding(9.81)).toBe(10);
  });

  it('allows 60% fill for <=24 in nipples (Ch.9 Note 4)', () => {
    // 1/2" EMT = 0.304 in2; 60% = 0.1824 in2; 13x 12 AWG = 0.1729 in2 (fails 40%, passes 60%)
    const normal = calculateConduitFill({
      racewayType: 'EMT',
      tradeSize: '1/2',
      entries: [{ size: '12', count: 13 }],
      isNipple: false,
    });
    const nipple = calculateConduitFill({
      racewayType: 'EMT',
      tradeSize: '1/2',
      entries: [{ size: '12', count: 13 }],
      isNipple: true,
    });
    expect(normal.passes).toBe(false);
    expect(nipple.passes).toBe(true);
    expect(nipple.fillLimitPct).toBe(60);
  });

  it('triggers Jam Ratio warning when 3 identical conductors fall inside D/d = 2.8 to 3.2', () => {
    // 1" EMT ID=1.049, 3 AWG THHN OD=0.352 -> D/d = 2.98 (WARNING!)
    const jammed = calculateConduitFill({
      racewayType: 'EMT',
      tradeSize: '1',
      entries: [{ size: '3', count: 3 }],
    });
    expect(jammed.jamRatio).toBeCloseTo(2.98, 2);
    expect(jammed.jamWarning).toBe(true);

    // 1/2" EMT ID=0.622, 12 AWG THHN OD=0.130 -> D/d = 4.78 (no jam)
    const safe = calculateConduitFill({
      racewayType: 'EMT',
      tradeSize: '1/2',
      entries: [{ size: '12', count: 3 }],
    });
    expect(safe.jamWarning).toBe(false);
  });

  it('sizes mixed conductor bundles accurately', () => {
    // 3x 1/0 (0.1855) + 1x 4 (0.0824) = 0.6389 in2 -> needs 1.5973 in2 -> 1-1/2" PVC40 (1.986 in2)
    const res = recommendMinConduitSize('PVC40', [
      { size: '1/0', count: 3 },
      { size: '4', count: 1 },
    ]);
    expect(res.tradeSize).toBe('1-1/2');
    expect(res.passes).toBe(true);
    expect(res.fillPct).toBeCloseTo(32.17, 1);
  });
});
