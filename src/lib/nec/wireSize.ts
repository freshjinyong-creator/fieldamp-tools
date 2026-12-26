import {
  WIRE_SIZES,
  necTable250122,
  necTable31015,
  table31016BySize,
  table8BySize,
  wireSizeIndex,
  type Material,
  type TempRatingC,
  type WireSize,
} from './schema';

export interface WireSizeInput {
  loadAmps: number;
  isContinuous: boolean;
  material: Material;
  insulationTempC?: TempRatingC;
  terminalTempC?: TempRatingC;
  ambientTempC?: number;
  currentCarryingConductors?: number;
  isNipple?: boolean;
  manualWireSize?: WireSize;
}

export interface WireSizeResult {
  loadAmps: number;
  requiredAmpacity: number;
  isContinuous: boolean;
  material: Material;
  insulationTempC: TempRatingC;
  requestedTerminalTempC: TempRatingC;
  effectiveTerminalTempC: TempRatingC;
  ambientTempC: number;
  ambientFactor: number;
  currentCarryingConductors: number;
  cccAdjustmentFactor: number;
  isNipple: boolean;
  selectedSize: WireSize;
  baseAmpacityAtInsulationTemp: number;
  deratedAmpacity: number;
  terminalLimitedAmpacity: number;
  finalAmpacity: number;
  recommendedOcpdAmps: number | null;
  smallConductorCapApplied: boolean;
  minEgcSize: WireSize | null;
  fitsAmpacity: boolean;
  warnings: string[];
}

export function getAmbientCorrectionFactor(ambientTempC: number, tempC: TempRatingC): number | null {
  const row = necTable31015.ambientCorrection.find((r) => ambientTempC >= r.minC && ambientTempC <= r.maxC);
  if (!row) return null;
  if (tempC === 60) return row.f60;
  if (tempC === 75) return row.f75;
  return row.f90;
}

export function getConductorAdjustmentFactor(ccc: number, isNipple = false): number {
  if (isNipple || ccc <= 3) return 1.0;
  const row = necTable31015.conductorAdjustment.find((r) => ccc >= r.minCount && ccc <= r.maxCount);
  return row ? row.factor : 0.35;
}

export function selectStandardOcpd(requiredAmps: number): number | null {
  return necTable250122.standardOcpdAmps.find((rating) => rating >= requiredAmps - 1e-9) ?? null;
}

export function getBaseEgcSize(ocpdAmps: number, material: Material): WireSize | null {
  const row = necTable250122.egcRows.find((r) => ocpdAmps <= r.maxOcpdAmps);
  if (!row) return null;
  return material === 'copper' ? row.copper : row.aluminum;
}

/**
 * Proportional Equipment Grounding Conductor upsizing per NEC 250.122(B)
 * when ungrounded conductors are increased in size beyond the minimum needed for ampacity
 * (e.g., to compensate for voltage drop).
 */
export function upsizeEgcProportionally(
  basePhaseSize: WireSize,
  finalPhaseSize: WireSize,
  baseEgcSize: WireSize,
): { egcSize: WireSize; upsized: boolean; ratio: number } {
  const basePhaseRow = table8BySize.get(basePhaseSize);
  const finalPhaseRow = table8BySize.get(finalPhaseSize);
  const baseEgcRow = table8BySize.get(baseEgcSize);
  if (!basePhaseRow || !finalPhaseRow || !baseEgcRow) {
    return { egcSize: baseEgcSize, upsized: false, ratio: 1 };
  }
  if (finalPhaseRow.cmil <= basePhaseRow.cmil) {
    return { egcSize: baseEgcSize, upsized: false, ratio: 1 };
  }
  const ratio = finalPhaseRow.cmil / basePhaseRow.cmil;
  const requiredEgcCmil = baseEgcRow.cmil * ratio;
  for (const size of WIRE_SIZES) {
    const row = table8BySize.get(size);
    if (row && row.cmil >= requiredEgcCmil) {
      return {
        egcSize: wireSizeIndex(size) > wireSizeIndex(baseEgcSize) ? size : baseEgcSize,
        upsized: wireSizeIndex(size) > wireSizeIndex(baseEgcSize),
        ratio,
      };
    }
  }
  return { egcSize: '500', upsized: true, ratio };
}

function getBaseTableAmpacity(size: WireSize, material: Material, tempC: TempRatingC): number | null {
  const row = table31016BySize.get(size);
  if (!row) return null;
  return row[material][String(tempC) as '60' | '75' | '90'];
}

export function calculateWireSize(input: WireSizeInput): WireSizeResult {
  if (!Number.isFinite(input.loadAmps) || input.loadAmps <= 0) {
    throw new Error('Load current must be a positive number.');
  }

  const insulationTempC: TempRatingC = input.insulationTempC ?? 90;
  const requestedTerminalTempC: TempRatingC = input.terminalTempC ?? 75;
  const ambientTempC = input.ambientTempC ?? 30;
  const currentCarryingConductors = Math.max(1, Math.round(input.currentCarryingConductors ?? 3));
  const isNipple = input.isNipple ?? false;

  const warnings: string[] = [];

  if (ambientTempC > 85 || ambientTempC < -40) {
    throw new Error('Ambient temperature must be between -40°C and 85°C.');
  }

  const requiredAmpacity = input.isContinuous ? input.loadAmps * 1.25 : input.loadAmps;

  // Ambient temperature correction uses the insulation temperature column (90°C for THHN/THWN-2)
  const ambientFactor = getAmbientCorrectionFactor(ambientTempC, insulationTempC);
  if (ambientFactor === null) {
    throw new Error(
      `Ambient temperature ${ambientTempC}°C exceeds ${insulationTempC}°C conductor insulation rating.`,
    );
  }

  const cccAdjustmentFactor = getConductorAdjustmentFactor(currentCarryingConductors, isNipple);
  if (isNipple && currentCarryingConductors > 3) {
    warnings.push(
      'Nipple <= 24 in: bundling adjustment factor (Table 310.15(C)(1)) exempted per NEC 310.15(C)(1)(a) / Ch.9 Note 4.',
    );
  }

  // Terminal temperature cannot exceed insulation rating
  const effectiveTerminalTempC: TempRatingC =
    requestedTerminalTempC > insulationTempC ? insulationTempC : requestedTerminalTempC;
  if (requestedTerminalTempC > insulationTempC) {
    warnings.push(
      `Terminal rating capped at ${insulationTempC}°C to match conductor insulation rating.`,
    );
  }
  if (effectiveTerminalTempC === 90) {
    warnings.push(
      '90°C terminal rating selected — verify BOTH source and load equipment terminals are listed for 90°C per NEC 110.14(C).',
    );
  }

  const smallCaps = necTable250122.smallConductorOcpdMax[input.material];
  const recommendedOcpdAmps = selectStandardOcpd(requiredAmpacity);

  const evaluateCandidate = (size: WireSize) => {
    const baseAtIns = getBaseTableAmpacity(size, input.material, insulationTempC);
    const termCap = getBaseTableAmpacity(size, input.material, effectiveTerminalTempC);
    if (baseAtIns === null || termCap === null) return null;

    const derated = baseAtIns * ambientFactor * cccAdjustmentFactor;
    const finalAmp = Math.min(derated, termCap);

    // NEC 240.4(D) small-conductor OCPD cap check
    const maxSmallOcpd = smallCaps[size];
    const smallCapTriggered =
      maxSmallOcpd !== undefined && recommendedOcpdAmps !== null && recommendedOcpdAmps > maxSmallOcpd;

    const meetsAmpacity = finalAmp >= requiredAmpacity - 1e-9 && !smallCapTriggered;
    return {
      size,
      baseAtIns,
      derated,
      termCap,
      finalAmp,
      smallCapTriggered,
      meetsAmpacity,
    };
  };

  let chosen = null;

  if (input.manualWireSize) {
    chosen = evaluateCandidate(input.manualWireSize);
    if (!chosen) {
      throw new Error(`${input.manualWireSize} AWG ${input.material} is not available in Table 310.16.`);
    }
    if (chosen.smallCapTriggered) {
      warnings.push(
        `NEC 240.4(D) caps ${input.manualWireSize} AWG ${input.material} overcurrent protection at ${smallCaps[input.manualWireSize]}A.`,
      );
    }
  } else {
    for (const size of WIRE_SIZES) {
      const candidate = evaluateCandidate(size);
      if (candidate && candidate.meetsAmpacity) {
        chosen = candidate;
        break;
      }
    }
    if (!chosen) {
      chosen = evaluateCandidate('500');
      if (chosen) {
        warnings.push(
          `Single 500 kcmil ${input.material} conductor does not meet ${requiredAmpacity.toFixed(1)}A after derating — consider parallel conductors (310.10(G)) or copper.`,
        );
      }
    }
  }

  if (!chosen) {
    throw new Error('Unable to evaluate conductor size.');
  }

  if (
    effectiveTerminalTempC < insulationTempC &&
    chosen.derated > chosen.termCap + 1e-9
  ) {
    warnings.push(
      `NEC 110.14(C) terminal limit caps usable ampacity from ${chosen.derated.toFixed(1)}A (${insulationTempC}°C derated) down to ${chosen.termCap.toFixed(1)}A (${effectiveTerminalTempC}°C terminal).`,
    );
  }

  if (recommendedOcpdAmps === null) {
    warnings.push('Required ampacity exceeds 400A MVP Table 250.122 lookup range.');
  }

  const minEgcSize =
    recommendedOcpdAmps !== null ? getBaseEgcSize(recommendedOcpdAmps, input.material) : null;

  return {
    loadAmps: input.loadAmps,
    requiredAmpacity,
    isContinuous: input.isContinuous,
    material: input.material,
    insulationTempC,
    requestedTerminalTempC,
    effectiveTerminalTempC,
    ambientTempC,
    ambientFactor,
    currentCarryingConductors,
    cccAdjustmentFactor,
    isNipple,
    selectedSize: chosen.size,
    baseAmpacityAtInsulationTemp: chosen.baseAtIns,
    deratedAmpacity: chosen.derated,
    terminalLimitedAmpacity: chosen.termCap,
    finalAmpacity: chosen.finalAmp,
    recommendedOcpdAmps,
    smallConductorCapApplied: chosen.smallCapTriggered,
    minEgcSize,
    fitsAmpacity: chosen.meetsAmpacity,
    warnings,
  };
}
