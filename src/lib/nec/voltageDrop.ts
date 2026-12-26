import {
  WIRE_SIZES,
  necTable8,
  table8BySize,
  table9BySize,
  wireSizeIndex,
  type Material,
  type PhaseType,
  type ReactanceGroup,
  type WireSize,
} from './schema';

export type VoltageDropMethod = 'table8-k' | 'table8-dc' | 'table9-ac';
export type VoltageDropStatus = 'PASS' | 'WARN' | 'FAIL';

export interface VoltageDropInput {
  voltage: number;
  currentAmps: number;
  oneWayLengthFt: number;
  wireSize: WireSize;
  material: Material;
  phase: PhaseType;
  method?: VoltageDropMethod;
  conduitMaterial?: ReactanceGroup;
  powerFactor?: number;
  parallelSets?: number;
  useSolidCopper?: boolean;
  maxBranchDropPct?: number;
}

export interface VoltageDropResult {
  method: VoltageDropMethod;
  phase: PhaseType;
  multiplier: number;
  voltage: number;
  currentAmps: number;
  oneWayLengthFt: number;
  wireSize: WireSize;
  material: Material;
  conduitMaterial: ReactanceGroup;
  powerFactor: number;
  parallelSets: number;
  cmil: number;
  kFactor?: number;
  resistanceOhmKft: number;
  reactanceOhmKft: number;
  effectiveImpedanceOhmKft: number;
  voltageDropVolts: number;
  voltageDropPct: number;
  voltageAtLoad: number;
  status: VoltageDropStatus;
  formulaDisplay: string;
  assumptions: string[];
}

export function getPhaseMultiplier(phase: PhaseType): number {
  return phase === '3ph' ? Math.sqrt(3) : 2;
}

export function classifyVoltageDrop(dropPct: number, maxBranchPct = 3.0): VoltageDropStatus {
  if (dropPct <= maxBranchPct + 1e-9) return 'PASS';
  if (dropPct <= 5.0 + 1e-9) return 'WARN';
  return 'FAIL';
}

export function calculateVoltageDrop(input: VoltageDropInput): VoltageDropResult {
  if (!Number.isFinite(input.voltage) || input.voltage <= 0) {
    throw new Error('System voltage must be a positive number.');
  }
  if (!Number.isFinite(input.currentAmps) || input.currentAmps <= 0) {
    throw new Error('Load current must be a positive number.');
  }
  if (!Number.isFinite(input.oneWayLengthFt) || input.oneWayLengthFt < 0) {
    throw new Error('One-way conductor length cannot be negative.');
  }

  const method: VoltageDropMethod = input.method ?? (input.phase === 'dc' ? 'table8-dc' : 'table9-ac');
  const conduitMaterial: ReactanceGroup = input.conduitMaterial ?? 'steel';
  const powerFactor = input.powerFactor ?? 0.85;
  if (!Number.isFinite(powerFactor) || powerFactor <= 0 || powerFactor > 1) {
    throw new Error('Power factor must be between 0 (exclusive) and 1 (inclusive).');
  }
  const parallelSets = Math.max(1, Math.round(input.parallelSets ?? 1));
  const multiplier = getPhaseMultiplier(input.phase);
  const maxBranchPct = input.maxBranchDropPct ?? 3.0;

  const t8 = table8BySize.get(input.wireSize);
  if (!t8) {
    throw new Error(`Wire size ${input.wireSize} not found in Chapter 9 Table 8.`);
  }

  const assumptions: string[] = [];
  let rOhmKft = 0;
  let xlOhmKft = 0;
  let zeOhmKft = 0;
  let voltageDropVolts = 0;
  let kFactor: number | undefined;
  let formulaDisplay = '';

  if (method === 'table8-k') {
    // CRITICAL: K is in ohm*CM/ft, so denominator MUST be CM (Circular Mils), NEVER 1,000!
    kFactor =
      input.material === 'copper' ? necTable8.kFactorAt75C.copper : necTable8.kFactorAt75C.aluminum;
    voltageDropVolts = (multiplier * kFactor * input.currentAmps * input.oneWayLengthFt) / (t8.cmil * parallelSets);
    zeOhmKft = (kFactor * 1000) / t8.cmil;
    rOhmKft = zeOhmKft;
    formulaDisplay =
      input.phase === '3ph'
        ? `VD = (√3 × ${kFactor} × ${input.currentAmps} × ${input.oneWayLengthFt}) / (${t8.cmil.toLocaleString()}${parallelSets > 1 ? ` × ${parallelSets}` : ''})`
        : `VD = (2 × ${kFactor} × ${input.currentAmps} × ${input.oneWayLengthFt}) / (${t8.cmil.toLocaleString()}${parallelSets > 1 ? ` × ${parallelSets}` : ''})`;
    assumptions.push(
      `DC / simple resistance approximation using K = ${kFactor} Ω·CM/ft at 75°C (denominator is Circular Mils = ${t8.cmil.toLocaleString()} CM, not 1,000).`,
    );
    assumptions.push('Ignores AC skin effect and conduit inductive reactance (XL).');
  } else if (method === 'table8-dc') {
    const r =
      input.material === 'copper'
        ? input.useSolidCopper && t8.cuSolidOhmKft !== null
          ? t8.cuSolidOhmKft
          : t8.cuStrandedOhmKft
        : t8.alOhmKft;
    if (r === null) {
      throw new Error(`${input.wireSize} AWG ${input.material} is not listed in Chapter 9 Table 8.`);
    }
    rOhmKft = r;
    zeOhmKft = r;
    voltageDropVolts = (multiplier * input.currentAmps * input.oneWayLengthFt * r) / (1000 * parallelSets);
    formulaDisplay =
      input.phase === '3ph'
        ? `VD = (√3 × ${input.currentAmps} × ${input.oneWayLengthFt} × ${r}) / (1000${parallelSets > 1 ? ` × ${parallelSets}` : ''})`
        : `VD = (2 × ${input.currentAmps} × ${input.oneWayLengthFt} × ${r}) / (1000${parallelSets > 1 ? ` × ${parallelSets}` : ''})`;
    assumptions.push(`NEC Ch.9 Table 8 DC resistance at 75°C (uncoated ${input.material}, Ω/1,000 ft).`);
    assumptions.push('Ignores AC inductive reactance; best for DC circuits or unity-PF rough checks.');
  } else {
    // Table 9 AC effective impedance
    const t9 = table9BySize.get(input.wireSize);
    if (!t9) {
      throw new Error(`Wire size ${input.wireSize} not found in Chapter 9 Table 9.`);
    }
    const rMap = input.material === 'copper' ? t9.rCu : t9.rAl;
    const r = rMap[conduitMaterial];
    if (r === null) {
      throw new Error(`${input.wireSize} AWG ${input.material} is not listed in Chapter 9 Table 9.`);
    }
    xlOhmKft = conduitMaterial === 'steel' ? t9.xlSteel : t9.xlPvcAl;
    rOhmKft = r;
    const sinTheta = Math.sin(Math.acos(powerFactor));
    zeOhmKft = r * powerFactor + xlOhmKft * sinTheta;
    voltageDropVolts =
      (multiplier * input.currentAmps * input.oneWayLengthFt * zeOhmKft) / (1000 * parallelSets);

    formulaDisplay =
      input.phase === '3ph'
        ? `Ze = ${r}×${powerFactor} + ${xlOhmKft}×${sinTheta.toFixed(4)} = ${zeOhmKft.toFixed(4)} Ω/kft; VD = (√3 × ${input.currentAmps} × ${input.oneWayLengthFt} × ${zeOhmKft.toFixed(4)}) / (1000${parallelSets > 1 ? ` × ${parallelSets}` : ''})`
        : `Ze = ${r}×${powerFactor} + ${xlOhmKft}×${sinTheta.toFixed(4)} = ${zeOhmKft.toFixed(4)} Ω/kft; VD = (2 × ${input.currentAmps} × ${input.oneWayLengthFt} × ${zeOhmKft.toFixed(4)}) / (1000${parallelSets > 1 ? ` × ${parallelSets}` : ''})`;

    assumptions.push(
      `NEC Ch.9 Table 9 AC impedance at 75°C, 60 Hz (${conduitMaterial} conduit, PF = ${powerFactor}).`,
    );
    if (input.phase === '1ph') {
      assumptions.push(
        'Note: Ch.9 Table 9 is published for 3-phase balanced conductors; using multiplier 2 with Table 9 Ze for 1-phase AC is a standard industry estimation method.',
      );
    }
    if (input.phase === 'dc') {
      assumptions.push('DC selected while using Table 9 AC mode — switch to Table 8 DC mode for exact DC resistance.');
    }
    if (input.wireSize === '350') {
      assumptions.push(
        'Data check flag: 350 kcmil Table 9 XL is inferred/interpolated pending printed NFPA NEC Table 9 verification — confirm against a printed codebook before final design.',
      );
    }
  }

  const voltageDropPct = (voltageDropVolts / input.voltage) * 100;
  const voltageAtLoad = input.voltage - voltageDropVolts;
  const status = classifyVoltageDrop(voltageDropPct, maxBranchPct);

  assumptions.push(
    'NEC 210.19 / 215.2 Informational Notes recommend ≤3% for branch/feeder or ≤5% combined (advisory, not mandatory unless required by local AHJ).',
  );

  return {
    method,
    phase: input.phase,
    multiplier,
    voltage: input.voltage,
    currentAmps: input.currentAmps,
    oneWayLengthFt: input.oneWayLengthFt,
    wireSize: input.wireSize,
    material: input.material,
    conduitMaterial,
    powerFactor,
    parallelSets,
    cmil: t8.cmil,
    kFactor,
    resistanceOhmKft: rOhmKft,
    reactanceOhmKft: xlOhmKft,
    effectiveImpedanceOhmKft: zeOhmKft,
    voltageDropVolts,
    voltageDropPct,
    voltageAtLoad,
    status,
    formulaDisplay,
    assumptions,
  };
}

export function recommendWireSizeForVoltageDrop(
  input: Omit<VoltageDropInput, 'wireSize'>,
  minWireSize: WireSize,
  targetDropPct = 3.0,
): { recommendedSize: WireSize; result: VoltageDropResult; upsizedForDrop: boolean } {
  const startIdx = Math.max(0, wireSizeIndex(minWireSize));
  let lastResult: VoltageDropResult | null = null;

  for (let i = startIdx; i < WIRE_SIZES.length; i++) {
    const size = WIRE_SIZES[i];
    if (input.material === 'aluminum' && size === '14') continue;
    const res = calculateVoltageDrop({
      ...input,
      wireSize: size,
      maxBranchDropPct: targetDropPct,
    });
    lastResult = res;
    if (res.voltageDropPct <= targetDropPct + 1e-9) {
      return {
        recommendedSize: size,
        result: res,
        upsizedForDrop: i > startIdx,
      };
    }
  }

  if (!lastResult) {
    throw new Error('Could not compute voltage drop recommendation.');
  }
  return {
    recommendedSize: lastResult.wireSize,
    result: lastResult,
    upsizedForDrop: wireSizeIndex(lastResult.wireSize) > startIdx,
  };
}
