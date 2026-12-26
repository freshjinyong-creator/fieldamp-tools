import { describe, expect, it } from 'vitest';
import { calculateWireSize, upsizeEgcProportionally } from '../../src/lib/nec/wireSize';

describe('Wire size & ampacity engine (Table 310.16, 110.14(C), 310.15, 240.4(D), 250.122)', () => {
  it('applies 125% continuous load factor and terminal temperature cap (EV 48A -> 60A)', () => {
    const cu75 = calculateWireSize({
      loadAmps: 48,
      isContinuous: true,
      material: 'copper',
      insulationTempC: 90,
      terminalTempC: 75,
      ambientTempC: 30,
      currentCarryingConductors: 2,
    });
    expect(cu75.requiredAmpacity).toBe(60);
    expect(cu75.recommendedOcpdAmps).toBe(60);
    expect(cu75.selectedSize).toBe('6');
    expect(cu75.finalAmpacity).toBe(65); // 75C terminal cap (not 75A 90C!)
    expect(cu75.minEgcSize).toBe('10');

    // Same 48A continuous on 60C terminals -> 6 AWG is only 55A -> must jump to 4 AWG (70A)
    const cu60 = calculateWireSize({
      loadAmps: 48,
      isContinuous: true,
      material: 'copper',
      insulationTempC: 90,
      terminalTempC: 60,
      ambientTempC: 30,
      currentCarryingConductors: 2,
    });
    expect(cu60.selectedSize).toBe('4');
    expect(cu60.finalAmpacity).toBe(70);
  });

  it('derates from 90C column in hot attic (42C, 6 CCCs) before applying 75C terminal cap', () => {
    const res = calculateWireSize({
      loadAmps: 20,
      isContinuous: true, // 25A required
      material: 'copper',
      insulationTempC: 90,
      terminalTempC: 75,
      ambientTempC: 42, // 0.87 factor at 90C
      currentCarryingConductors: 6, // 0.80 factor
    });
    // 10 AWG Cu: 40A * 0.87 * 0.80 = 27.84A >= 25A (vs 75C cap 35A)
    expect(res.selectedSize).toBe('10');
    expect(res.ambientFactor).toBe(0.87);
    expect(res.cccAdjustmentFactor).toBe(0.8);
    expect(res.deratedAmpacity).toBeCloseTo(27.84, 2);
    expect(res.finalAmpacity).toBeCloseTo(27.84, 2);
    expect(res.fitsAmpacity).toBe(true);
  });

  it('exempts <=24 in nipple from 310.15(C)(1) bundling factor', () => {
    const res = calculateWireSize({
      loadAmps: 20,
      isContinuous: true,
      material: 'copper',
      insulationTempC: 90,
      terminalTempC: 75,
      ambientTempC: 30,
      currentCarryingConductors: 6,
      isNipple: true,
    });
    expect(res.cccAdjustmentFactor).toBe(1.0);
  });

  it('enforces NEC 240.4(D) small conductor OCPD caps for copper and aluminum', () => {
    // 22A non-cont Cu needs 25A OCPD -> 12 AWG Cu capped at 20A -> must select 10 AWG Cu
    const cu = calculateWireSize({
      loadAmps: 22,
      isContinuous: false,
      material: 'copper',
      insulationTempC: 90,
      terminalTempC: 75,
    });
    expect(cu.recommendedOcpdAmps).toBe(25);
    expect(cu.selectedSize).toBe('10');

    // 16A non-cont Al needs 20A OCPD -> 12 AWG Al capped at 15A -> must select 10 AWG Al
    const al = calculateWireSize({
      loadAmps: 16,
      isContinuous: false,
      material: 'aluminum',
      insulationTempC: 90,
      terminalTempC: 75,
    });
    expect(al.recommendedOcpdAmps).toBe(20);
    expect(al.selectedSize).toBe('10');
  });

  it('scales EGC proportionally per NEC 250.122(B)', () => {
    // Phase 1 AWG Al (83,690) -> 1/0 AWG Al (105,600), ratio = 1.2618
    // Base EGC 6 AWG Al (26,240) * 1.2618 = 33,109 CM -> 4 AWG Al (41,740 CM)
    const up = upsizeEgcProportionally('1', '1/0', '6');
    expect(up.upsized).toBe(true);
    expect(up.egcSize).toBe('4');
  });
});
