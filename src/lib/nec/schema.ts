import metaRaw from '../../data/codes/nec-us/meta.json';
import table1Raw from '../../data/codes/nec-us/table1-limits.json';
import table4Raw from '../../data/codes/nec-us/table4-raceways.json';
import table5Raw from '../../data/codes/nec-us/table5-conductors.json';
import table8Raw from '../../data/codes/nec-us/table8-dc.json';
import table9Raw from '../../data/codes/nec-us/table9-ac.json';
import table31016Raw from '../../data/codes/nec-us/table310-16.json';
import table31015Raw from '../../data/codes/nec-us/table310-15.json';
import table250122Raw from '../../data/codes/nec-us/table250-122.json';

export const WIRE_SIZES = [
  '14',
  '12',
  '10',
  '8',
  '6',
  '4',
  '3',
  '2',
  '1',
  '1/0',
  '2/0',
  '3/0',
  '4/0',
  '250',
  '300',
  '350',
  '400',
  '500',
] as const;

export type WireSize = (typeof WIRE_SIZES)[number];
export type Material = 'copper' | 'aluminum';
export type TempRatingC = 60 | 75 | 90;
export type RacewayType = 'EMT' | 'PVC40' | 'RMC';
export type ReactanceGroup = 'pvc' | 'aluminum' | 'steel';
export type PhaseType = 'dc' | '1ph' | '3ph';

export interface NecMeta {
  codeSystem: string;
  editionReference: string;
  lastCrossChecked: string;
  disclaimer: string;
  copyrightNotice: string;
  verificationFlags: string[];
}

export interface NecTable1 {
  oneConductor: number;
  twoConductors: number;
  threeOrMoreConductors: number;
  nippleMaxLengthIn: number;
  nippleFill: number;
  note7RoundUpThreshold: number;
  jamRatioWarningMin: number;
  jamRatioWarningMax: number;
}

export interface RacewaySize {
  tradeSize: string;
  metricDesignator: number;
  idIn: number;
  areaIn2: number;
}

export interface RacewayGroup {
  label: string;
  reactanceGroup: ReactanceGroup;
  sizes: RacewaySize[];
}

export interface NecTable4 {
  verificationNote?: string;
  raceways: Record<RacewayType, RacewayGroup>;
}

export interface NecTable5 {
  insulation: string;
  conductors: Array<{ size: WireSize; diameterIn: number; areaIn2: number }>;
}

export interface NecTable8 {
  kFactorAt75C: { copper: number; aluminum: number };
  conductors: Array<{
    size: WireSize;
    cmil: number;
    cuSolidOhmKft: number | null;
    cuStrandedOhmKft: number;
    alOhmKft: number | null;
  }>;
}

export interface AcResistanceMap {
  pvc: number | null;
  aluminum: number | null;
  steel: number | null;
}

export interface NecTable9 {
  referenceTempC: number;
  baselinePowerFactor: number;
  notes: string;
  verificationNote?: string;
  conductors: Array<{
    size: WireSize;
    xlPvcAl: number;
    xlSteel: number;
    rCu: AcResistanceMap;
    rAl: AcResistanceMap;
    verificationFlag?: string;
  }>;
}

export interface TempAmpMap {
  '60': number | null;
  '75': number | null;
  '90': number | null;
}

export interface NecTable31016 {
  ambientBaseC: number;
  conductors: Array<{
    size: WireSize;
    copper: TempAmpMap;
    aluminum: TempAmpMap;
  }>;
}

export interface NecTable31015 {
  ambientCorrection: Array<{
    minC: number;
    maxC: number;
    f60: number | null;
    f75: number | null;
    f90: number | null;
  }>;
  conductorAdjustment: Array<{
    minCount: number;
    maxCount: number;
    factor: number;
  }>;
}

export interface NecTable250122 {
  standardOcpdAmps: number[];
  egcRows: Array<{
    maxOcpdAmps: number;
    copper: WireSize;
    aluminum: WireSize;
  }>;
  smallConductorOcpdMax: {
    copper: Record<string, number>;
    aluminum: Record<string, number>;
  };
}

// Runtime data exports stay zero-dependency for small client JS bundles.
// Full Zod validation runs in tests/nec/schema.test.ts during CI/test gate.
export const necMeta = metaRaw as NecMeta;
export const necTable1 = table1Raw as NecTable1;
export const necTable4 = table4Raw as NecTable4;
export const necTable5 = table5Raw as NecTable5;
export const necTable8 = table8Raw as NecTable8;
export const necTable9 = table9Raw as NecTable9;
export const necTable31016 = table31016Raw as NecTable31016;
export const necTable31015 = table31015Raw as NecTable31015;
export const necTable250122 = table250122Raw as NecTable250122;

export const table5BySize = new Map(necTable5.conductors.map((r) => [r.size, r]));
export const table8BySize = new Map(necTable8.conductors.map((r) => [r.size, r]));
export const table9BySize = new Map(necTable9.conductors.map((r) => [r.size, r]));
export const table31016BySize = new Map(necTable31016.conductors.map((r) => [r.size, r]));

export function wireSizeIndex(size: WireSize): number {
  return WIRE_SIZES.indexOf(size);
}
