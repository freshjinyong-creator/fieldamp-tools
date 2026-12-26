import { describe, expect, it } from 'vitest';
import { PRESETS, calculateIntegrated } from '../../src/lib/nec/integrated';

describe('Integrated 3-in-1 calculator presets & coupled upsizing', () => {
  it('computes 48A EV Charger preset (240V, 100 ft, Cu THHN, EMT) accurately', () => {
    const res = calculateIntegrated(PRESETS['ev-charger-48a'].input);
    expect(res.ampacityStep.requiredAmpacity).toBe(60);
    expect(res.ampacityStep.recommendedOcpdAmps).toBe(60);
    expect(res.finalPhaseWireSize).toBe('6');
    expect(res.upsizedForVoltageDrop).toBe(false);
    expect(res.egcSize).toBe('10');
    expect(res.voltageDropStep.voltageDropPct).toBeLessThan(2.1);
    expect(res.voltageDropStep.voltageDropPct).toBeGreaterThan(1.9);
    // 2x #6 (0.0507) + 1x #10 (0.0211) = 0.1225 > 0.1216 (1/2" EMT 40%) -> 3/4" EMT
    expect(res.conduitStep.tradeSize).toBe('3/4');
    expect(res.overallStatus).toBe('PASS');
    expect(res.copyText).toContain('FieldAmp NEC Ref [PASS]');
  });

  it('upsizes 48A EV Charger at 200 ft from 6 AWG to 4 AWG Cu and strictly scales EGC per 250.122(B)', () => {
    const res = calculateIntegrated({
      ...PRESETS['ev-charger-48a'].input,
      oneWayLengthFt: 200,
    });
    expect(res.ampacityStep.selectedSize).toBe('6');
    expect(res.finalPhaseWireSize).toBe('4');
    expect(res.upsizedForVoltageDrop).toBe(true);
    // Strict Table 8 CM math: 10,380 * (41,740 / 26,240) = 16,511.48 CM > 16,510 CM (8 AWG) -> conservative 6 AWG Cu
    expect(res.egcSize).toBe('6');
    expect(res.egcUpsizedProportionally).toBe(true);
    expect(res.voltageDropStep.voltageDropPct).toBeLessThanOrEqual(3);
    expect(res.overallStatus).toBe('PASS');
  });

  it('computes 100A Subpanel preset (240V, 150 ft, Al THHN, PVC40) with VD + EGC upsize', () => {
    const res = calculateIntegrated(PRESETS['subpanel-100a'].input);
    expect(res.ampacityStep.selectedSize).toBe('1');
    expect(res.finalPhaseWireSize).toBe('1/0');
    expect(res.upsizedForVoltageDrop).toBe(true);
    expect(res.egcSize).toBe('4');
    expect(res.egcUpsizedProportionally).toBe(true);
    expect(res.conduitStep.tradeSize).toBe('1-1/2');
    expect(res.conduitStep.passes).toBe(true);
    expect(res.overallStatus).toBe('PASS');
  });
});
