import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  WIRE_SIZES,
  necMeta,
  necTable1,
  necTable250122,
  necTable31015,
  necTable31016,
  necTable4,
  necTable5,
  necTable8,
  necTable9,
} from '../../src/lib/nec/schema';

describe('NEC reference schema integrity', () => {
  it('passes strict Zod schema validation across all JSON lookup tables', () => {
    const sizeEnum = z.enum(WIRE_SIZES);
    z.object({
      codeSystem: z.string().min(1),
      editionReference: z.string().min(1),
      verificationFlags: z.array(z.string()),
    }).parse(necMeta);
    z.object({
      oneConductor: z.number().gt(0).lt(1),
      twoConductors: z.number().gt(0).lt(1),
      threeOrMoreConductors: z.number().gt(0).lt(1),
      nippleFill: z.number().gt(0).lt(1),
      note7RoundUpThreshold: z.number().gt(0).lt(1),
    }).parse(necTable1);
    z.object({
      standardOcpdAmps: z.array(z.number().int().positive()).min(10),
      egcRows: z.array(z.object({ maxOcpdAmps: z.number().positive(), copper: sizeEnum, aluminum: sizeEnum })),
    }).parse(necTable250122);
    z.object({
      ambientCorrection: z.array(z.object({ minC: z.number(), maxC: z.number() })).min(10),
      conductorAdjustment: z.array(z.object({ minCount: z.number(), maxCount: z.number(), factor: z.number().gt(0).lte(1) })).min(5),
    }).parse(necTable31015);
  });

  it('covers all 18 standard wire sizes from 14 AWG to 500 kcmil in every table', () => {
    expect(necTable5.conductors.map((c) => c.size)).toEqual([...WIRE_SIZES]);
    expect(necTable8.conductors.map((c) => c.size)).toEqual([...WIRE_SIZES]);
    expect(necTable9.conductors.map((c) => c.size)).toEqual([...WIRE_SIZES]);
    expect(necTable31016.conductors.map((c) => c.size)).toEqual([...WIRE_SIZES]);
  });

  it('has strictly increasing conduit ID and area matching pi*(ID/2)^2 within 0.005 in2', () => {
    for (const [rwKey, rw] of Object.entries(necTable4.raceways)) {
      for (let i = 0; i < rw.sizes.length; i++) {
        const s = rw.sizes[i];
        const expected = Math.PI * Math.pow(s.idIn / 2, 2);
        expect(
          Math.abs(s.areaIn2 - expected),
          `${rwKey} ${s.tradeSize}" area ${s.areaIn2} vs computed ${expected.toFixed(4)}`,
        ).toBeLessThan(0.005);

        if (i > 0) {
          expect(s.idIn).toBeGreaterThan(rw.sizes[i - 1].idIn);
          expect(s.areaIn2).toBeGreaterThan(rw.sizes[i - 1].areaIn2);
        }
      }
    }
  });

  it('has strictly increasing THHN diameters and areas matching pi*(OD/2)^2', () => {
    for (let i = 0; i < necTable5.conductors.length; i++) {
      const c = necTable5.conductors[i];
      const expected = Math.PI * Math.pow(c.diameterIn / 2, 2);
      expect(
        Math.abs(c.areaIn2 - expected),
        `THHN ${c.size} area ${c.areaIn2} vs computed ${expected.toFixed(5)}`,
      ).toBeLessThan(0.0005);
      if (i > 0) {
        expect(c.diameterIn).toBeGreaterThan(necTable5.conductors[i - 1].diameterIn);
        expect(c.areaIn2).toBeGreaterThan(necTable5.conductors[i - 1].areaIn2);
      }
    }
  });

  it('has strictly increasing circular mils and strictly decreasing DC resistance in Table 8', () => {
    for (let i = 1; i < necTable8.conductors.length; i++) {
      const prev = necTable8.conductors[i - 1];
      const curr = necTable8.conductors[i];
      expect(curr.cmil).toBeGreaterThan(prev.cmil);
      expect(curr.cuStrandedOhmKft).toBeLessThan(prev.cuStrandedOhmKft);
      if (prev.alOhmKft !== null && curr.alOhmKft !== null) {
        expect(curr.alOhmKft).toBeLessThan(prev.alOhmKft);
      }
    }
  });

  it('matches Table 8 DC copper resistance against K=12.9 ohm*CM/ft within 5%', () => {
    for (const row of necTable8.conductors) {
      const rFromK = (necTable8.kFactorAt75C.copper * 1000) / row.cmil;
      const relDiff = Math.abs(row.cuStrandedOhmKft - rFromK) / row.cuStrandedOhmKft;
      expect(relDiff, `${row.size} Rdc=${row.cuStrandedOhmKft} vs K/CM=${rFromK.toFixed(4)}`).toBeLessThan(0.05);
    }
  });

  it('has strictly non-decreasing Table 310.16 ampacities', () => {
    for (let i = 1; i < necTable31016.conductors.length; i++) {
      const prev = necTable31016.conductors[i - 1];
      const curr = necTable31016.conductors[i];
      expect(curr.copper['75']!).toBeGreaterThan(prev.copper['75']!);
      expect(curr.copper['90']!).toBeGreaterThan(prev.copper['90']!);
      if (prev.aluminum['75'] !== null && curr.aluminum['75'] !== null) {
        expect(curr.aluminum['75']).toBeGreaterThan(prev.aluminum['75']);
      }
    }
  });
});
