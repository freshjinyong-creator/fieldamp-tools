import { describe, expect, it } from 'vitest';
import { calculateVoltageDrop } from '../../src/lib/nec/voltageDrop';

describe('Voltage drop engine (Table 8 K/CM, Table 8 DC, Table 9 AC)', () => {
  it('uses CM (not 1,000) as denominator in K-factor mode — preventing the 6.5x to 500x error', () => {
    const res12 = calculateVoltageDrop({
      voltage: 120,
      currentAmps: 20,
      oneWayLengthFt: 100,
      wireSize: '12',
      material: 'copper',
      phase: '1ph',
      method: 'table8-k',
    });
    // Correct: 2 * 12.9 * 20 * 100 / 6530 = 7.902 V (NOT 51.6 V!)
    expect(res12.voltageDropVolts).toBeCloseTo(7.902, 2);
    expect(res12.voltageDropPct).toBeCloseTo(6.585, 2);

    const res500 = calculateVoltageDrop({
      voltage: 480,
      currentAmps: 300,
      oneWayLengthFt: 200,
      wireSize: '500',
      material: 'copper',
      phase: '3ph',
      method: 'table8-k',
    });
    // Correct: sqrt(3) * 12.9 * 300 * 200 / 500000 = 2.681 V (NOT 1,340.6 V!)
    expect(res500.voltageDropVolts).toBeCloseTo(2.681, 2);
  });

  it('matches known Table 8 DC resistance benchmarks for EV charger and 100A feeders', () => {
    // 48A, 240V, 100 ft, 6 AWG Cu -> 2*48*100*0.491/1000 = 4.7136V (1.964%)
    const ev = calculateVoltageDrop({
      voltage: 240,
      currentAmps: 48,
      oneWayLengthFt: 100,
      wireSize: '6',
      material: 'copper',
      phase: '1ph',
      method: 'table8-dc',
    });
    expect(ev.voltageDropVolts).toBeCloseTo(4.714, 2);
    expect(ev.voltageDropPct).toBeCloseTo(1.964, 2);
    expect(ev.status).toBe('PASS');

    // 100A, 240V, 150 ft, 2 AWG Cu -> 5.82V (2.425%)
    const f150 = calculateVoltageDrop({
      voltage: 240,
      currentAmps: 100,
      oneWayLengthFt: 150,
      wireSize: '2',
      material: 'copper',
      phase: '1ph',
      method: 'table8-dc',
    });
    expect(f150.voltageDropVolts).toBeCloseTo(5.82, 2);
    expect(f150.status).toBe('PASS');

    // 100A, 240V, 200 ft, 1 AWG Cu -> 6.16V (2.567%)
    const f200Cu = calculateVoltageDrop({
      voltage: 240,
      currentAmps: 100,
      oneWayLengthFt: 200,
      wireSize: '1',
      material: 'copper',
      phase: '1ph',
      method: 'table8-dc',
    });
    expect(f200Cu.voltageDropVolts).toBeCloseTo(6.16, 2);
    expect(f200Cu.status).toBe('PASS');

    // 100A, 240V, 200 ft, 2/0 Al -> 6.36V (2.65%)
    const f200Al = calculateVoltageDrop({
      voltage: 240,
      currentAmps: 100,
      oneWayLengthFt: 200,
      wireSize: '2/0',
      material: 'aluminum',
      phase: '1ph',
      method: 'table8-dc',
    });
    expect(f200Al.voltageDropVolts).toBeCloseTo(6.36, 2);
    expect(f200Al.status).toBe('PASS');
  });

  it('recomputes Table 9 Ze dynamically by power factor and distinguishes steel vs PVC conduit', () => {
    const pvc = calculateVoltageDrop({
      voltage: 480,
      currentAmps: 250,
      oneWayLengthFt: 300,
      wireSize: '250',
      material: 'copper',
      phase: '3ph',
      method: 'table9-ac',
      conduitMaterial: 'pvc',
      powerFactor: 0.85,
    });
    const steel = calculateVoltageDrop({
      voltage: 480,
      currentAmps: 250,
      oneWayLengthFt: 300,
      wireSize: '250',
      material: 'copper',
      phase: '3ph',
      method: 'table9-ac',
      conduitMaterial: 'steel',
      powerFactor: 0.85,
    });
    const pf1 = calculateVoltageDrop({
      voltage: 480,
      currentAmps: 250,
      oneWayLengthFt: 300,
      wireSize: '250',
      material: 'copper',
      phase: '3ph',
      method: 'table9-ac',
      conduitMaterial: 'pvc',
      powerFactor: 1.0,
    });

    // At PF=0.85: PVC Ze = 0.052*0.85 + 0.041*sin(acos(0.85)) = 0.06580 ohm/kft
    expect(pvc.effectiveImpedanceOhmKft).toBeCloseTo(0.0658, 3);
    // Steel has higher R (0.054) and XL (0.052) -> higher drop
    expect(steel.voltageDropVolts).toBeGreaterThan(pvc.voltageDropVolts);
    // At PF=1.0: Ze === R (0.052)
    expect(pf1.effectiveImpedanceOhmKft).toBeCloseTo(0.052, 4);
  });

  it('divides voltage drop by parallelSets', () => {
    const single = calculateVoltageDrop({
      voltage: 480,
      currentAmps: 400,
      oneWayLengthFt: 300,
      wireSize: '250',
      material: 'copper',
      phase: '3ph',
      method: 'table8-dc',
      parallelSets: 1,
    });
    const dual = calculateVoltageDrop({
      voltage: 480,
      currentAmps: 400,
      oneWayLengthFt: 300,
      wireSize: '250',
      material: 'copper',
      phase: '3ph',
      method: 'table8-dc',
      parallelSets: 2,
    });
    expect(dual.voltageDropVolts).toBeCloseTo(single.voltageDropVolts / 2, 6);
  });
});
