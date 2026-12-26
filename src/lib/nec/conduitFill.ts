import {
  necTable1,
  necTable4,
  table5BySize,
  type RacewayType,
  type WireSize,
} from './schema';

export interface WireBundleEntry {
  size: WireSize;
  count: number;
}

export interface ConduitFillInput {
  racewayType: RacewayType;
  tradeSize: string;
  entries: WireBundleEntry[];
  isNipple?: boolean;
}

export interface ConduitFillResult {
  racewayType: RacewayType;
  racewayLabel: string;
  tradeSize: string;
  conduitIdIn: number;
  conduitAreaIn2: number;
  totalConductorCount: number;
  fillLimitFraction: number;
  fillLimitPct: number;
  allowableAreaIn2: number;
  usedAreaIn2: number;
  fillPct: number;
  passes: boolean;
  isNipple: boolean;
  note7Applied: boolean;
  jamRatio: number | null;
  jamWarning: boolean;
  warnings: string[];
  breakdown: Array<{
    size: WireSize;
    count: number;
    diameterIn: number;
    eachAreaIn2: number;
    subtotalAreaIn2: number;
  }>;
}

export function getFillLimitFraction(totalConductors: number, isNipple = false): number {
  if (isNipple) return necTable1.nippleFill;
  if (totalConductors <= 1) return necTable1.oneConductor;
  if (totalConductors === 2) return necTable1.twoConductors;
  return necTable1.threeOrMoreConductors;
}

/**
 * NEC Chapter 9 Note 7 rounding rule for same-size conductors:
 * if decimal portion >= 0.8, round UP to the next whole number.
 */
export function applyNote7Rounding(rawMaxCount: number): number {
  const whole = Math.floor(rawMaxCount);
  const fraction = rawMaxCount - whole;
  return fraction + 1e-9 >= necTable1.note7RoundUpThreshold ? whole + 1 : whole;
}

export function maxSameSizeConductors(
  racewayType: RacewayType,
  tradeSize: string,
  wireSize: WireSize,
  isNipple = false,
): { maxCount: number; rawRatio: number; fillLimitPct: number; allowableAreaIn2: number } {
  const raceway = necTable4.raceways[racewayType];
  const sizeRow = raceway.sizes.find((s) => s.tradeSize === tradeSize);
  if (!sizeRow) {
    throw new Error(`Trade size ${tradeSize} not found for ${racewayType}.`);
  }
  const wire = table5BySize.get(wireSize);
  if (!wire) {
    throw new Error(`Wire size ${wireSize} not found in Chapter 9 Table 5.`);
  }

  // Test 3+ limit first (40%, or 60% nipple)
  const limit3 = isNipple ? necTable1.nippleFill : necTable1.threeOrMoreConductors;
  const allow3 = sizeRow.areaIn2 * limit3;
  const raw3 = allow3 / wire.areaIn2;
  const max3 = applyNote7Rounding(raw3);
  if (max3 >= 3) {
    return {
      maxCount: max3,
      rawRatio: raw3,
      fillLimitPct: limit3 * 100,
      allowableAreaIn2: allow3,
    };
  }

  // Test 2-conductor limit (31%)
  const limit2 = isNipple ? necTable1.nippleFill : necTable1.twoConductors;
  const allow2 = sizeRow.areaIn2 * limit2;
  const raw2 = allow2 / wire.areaIn2;
  if (applyNote7Rounding(raw2) >= 2) {
    return {
      maxCount: 2,
      rawRatio: raw2,
      fillLimitPct: limit2 * 100,
      allowableAreaIn2: allow2,
    };
  }

  // Test 1-conductor limit (53%)
  const limit1 = isNipple ? necTable1.nippleFill : necTable1.oneConductor;
  const allow1 = sizeRow.areaIn2 * limit1;
  const raw1 = allow1 / wire.areaIn2;
  if (applyNote7Rounding(raw1) >= 1) {
    return {
      maxCount: 1,
      rawRatio: raw1,
      fillLimitPct: limit1 * 100,
      allowableAreaIn2: allow1,
    };
  }

  return {
    maxCount: 0,
    rawRatio: raw1,
    fillLimitPct: limit1 * 100,
    allowableAreaIn2: allow1,
  };
}

export function calculateConduitFill(input: ConduitFillInput): ConduitFillResult {
  const raceway = necTable4.raceways[input.racewayType];
  const sizeRow = raceway.sizes.find((s) => s.tradeSize === input.tradeSize);
  if (!sizeRow) {
    throw new Error(`Trade size ${input.tradeSize} not found for ${input.racewayType}.`);
  }

  const cleanEntries = input.entries.filter((e) => e.count > 0);
  const totalConductorCount = cleanEntries.reduce((sum, e) => sum + e.count, 0);
  if (totalConductorCount <= 0) {
    throw new Error('At least one conductor is required for conduit fill.');
  }

  const isNipple = input.isNipple ?? false;
  const fillLimitFraction = getFillLimitFraction(totalConductorCount, isNipple);
  const allowableAreaIn2 = sizeRow.areaIn2 * fillLimitFraction;

  const breakdown = cleanEntries.map((entry) => {
    const wire = table5BySize.get(entry.size);
    if (!wire) {
      throw new Error(`Wire size ${entry.size} not found in Chapter 9 Table 5.`);
    }
    return {
      size: entry.size,
      count: entry.count,
      diameterIn: wire.diameterIn,
      eachAreaIn2: wire.areaIn2,
      subtotalAreaIn2: wire.areaIn2 * entry.count,
    };
  });

  const usedAreaIn2 = breakdown.reduce((sum, b) => sum + b.subtotalAreaIn2, 0);
  const fillPct = (usedAreaIn2 / sizeRow.areaIn2) * 100;

  // Determine whether same-size Note 7 rule applies
  const isSameSize = cleanEntries.length === 1;
  let passes = usedAreaIn2 <= allowableAreaIn2 + 1e-9;
  let note7Applied = false;

  if (isSameSize && !passes) {
    const singleWire = breakdown[0];
    const maxAllowed = applyNote7Rounding(allowableAreaIn2 / singleWire.eachAreaIn2);
    if (singleWire.count <= maxAllowed) {
      passes = true;
      note7Applied = true;
    }
  }

  const warnings: string[] = [];
  if (isNipple) {
    warnings.push(
      '60% nipple fill (Ch.9 Note 4) applies ONLY when raceway length is 24 in (600 mm) or less between boxes/enclosures.',
    );
  }
  if (note7Applied) {
    warnings.push(
      'Passes under NEC Ch.9 Note 7 rounding rule (fractional conductor count >= 0.8 rounds up to next whole conductor).',
    );
  }

  // Jam Ratio check (NEC Ch.9 Table 1 Informational Note No. 2) for 3 same-size conductors
  let jamRatio: number | null = null;
  let jamWarning = false;
  if (isSameSize && totalConductorCount === 3) {
    const d = breakdown[0].diameterIn;
    jamRatio = sizeRow.idIn / d;
    if (
      jamRatio >= necTable1.jamRatioWarningMin - 1e-9 &&
      jamRatio <= necTable1.jamRatioWarningMax + 1e-9
    ) {
      jamWarning = true;
      warnings.push(
        `Jam Ratio warning: D/d = ${jamRatio.toFixed(2)} falls inside 2.8–3.2 (NEC Ch.9 Informational Note No. 2). Conductors may wedge during pulls with bends — consider upsizing one trade size.`,
      );
    }
  }

  if (!passes) {
    warnings.push(
      `Exceeds ${Math.round(fillLimitFraction * 100)}% limit (${usedAreaIn2.toFixed(4)} in² > ${allowableAreaIn2.toFixed(4)} in²). Upsize conduit trade size.`,
    );
  }

  return {
    racewayType: input.racewayType,
    racewayLabel: raceway.label,
    tradeSize: sizeRow.tradeSize,
    conduitIdIn: sizeRow.idIn,
    conduitAreaIn2: sizeRow.areaIn2,
    totalConductorCount,
    fillLimitFraction,
    fillLimitPct: fillLimitFraction * 100,
    allowableAreaIn2,
    usedAreaIn2,
    fillPct,
    passes,
    isNipple,
    note7Applied,
    jamRatio,
    jamWarning,
    warnings,
    breakdown,
  };
}

export function recommendMinConduitSize(
  racewayType: RacewayType,
  entries: WireBundleEntry[],
  isNipple = false,
): ConduitFillResult {
  const sizes = necTable4.raceways[racewayType].sizes;
  let last: ConduitFillResult | null = null;
  for (const s of sizes) {
    const res = calculateConduitFill({
      racewayType,
      tradeSize: s.tradeSize,
      entries,
      isNipple,
    });
    last = res;
    if (res.passes) return res;
  }
  if (!last) {
    throw new Error(`No sizes available for raceway ${racewayType}.`);
  }
  return last;
}
