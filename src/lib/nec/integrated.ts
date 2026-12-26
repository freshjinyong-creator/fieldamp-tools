import {
  necTable4,
  type Material,
  type PhaseType,
  type RacewayType,
  type TempRatingC,
  type WireSize,
} from './schema';
import {
  calculateConduitFill,
  recommendMinConduitSize,
  type ConduitFillResult,
  type WireBundleEntry,
} from './conduitFill';
import { formatWireSize } from './units';
import {
  calculateVoltageDrop,
  recommendWireSizeForVoltageDrop,
  type VoltageDropMethod,
  type VoltageDropResult,
} from './voltageDrop';
import {
  calculateWireSize,
  upsizeEgcProportionally,
  type WireSizeResult,
} from './wireSize';

export interface IntegratedCalcInput {
  loadAmps: number;
  voltage: number;
  phase: PhaseType;
  isContinuous: boolean;
  material: Material;
  insulationTempC: TempRatingC;
  terminalTempC: TempRatingC;
  ambientTempC: number;
  oneWayLengthFt: number;
  targetDropPct: number;
  powerFactor: number;
  vdMethod: VoltageDropMethod;
  racewayType: RacewayType;
  conduitTradeSize: string | 'auto';
  ungroundedCount: number;
  includeNeutral: boolean;
  includeEgc: boolean;
  extraCccs: number;
  isNipple: boolean;
}

export interface IntegratedCalcResult {
  input: IntegratedCalcInput;
  ampacityStep: WireSizeResult;
  voltageDropStep: VoltageDropResult;
  voltageDropAtDesignLoadPct: number;
  finalPhaseWireSize: WireSize;
  upsizedForVoltageDrop: boolean;
  egcSize: WireSize | null;
  egcUpsizedProportionally: boolean;
  egcRatio: number;
  conduitEntries: WireBundleEntry[];
  conduitStep: ConduitFillResult;
  overallStatus: 'PASS' | 'WARN' | 'FAIL';
  allWarnings: string[];
  copyText: string;
}

export const PRESETS: Record<string, { label: string; description: string; input: IntegratedCalcInput }> = {
  'ev-charger-48a': {
    label: '48A EV Charger',
    description: '240V 1-phase · Continuous 125% = 60A · Cu THHN · EMT',
    input: {
      loadAmps: 48,
      voltage: 240,
      phase: '1ph',
      isContinuous: true,
      material: 'copper',
      insulationTempC: 90,
      terminalTempC: 75,
      ambientTempC: 30,
      oneWayLengthFt: 100,
      targetDropPct: 3,
      powerFactor: 0.99,
      vdMethod: 'table9-ac',
      racewayType: 'EMT',
      conduitTradeSize: 'auto',
      ungroundedCount: 2,
      includeNeutral: false,
      includeEgc: true,
      extraCccs: 0,
      isNipple: false,
    },
  },
  'subpanel-100a': {
    label: '100A Subpanel',
    description: '240V 1-phase · Feeder · Al THHN · PVC Sch 40 · 150 ft',
    input: {
      loadAmps: 100,
      voltage: 240,
      phase: '1ph',
      isContinuous: false,
      material: 'aluminum',
      insulationTempC: 90,
      terminalTempC: 75,
      ambientTempC: 30,
      oneWayLengthFt: 150,
      targetDropPct: 3,
      powerFactor: 0.9,
      vdMethod: 'table9-ac',
      racewayType: 'PVC40',
      conduitTradeSize: 'auto',
      ungroundedCount: 2,
      includeNeutral: true,
      includeEgc: true,
      extraCccs: 0,
      isNipple: false,
    },
  },
};

export function calculateIntegrated(input: IntegratedCalcInput): IntegratedCalcResult {
  const ungroundedCount = Math.max(1, Math.round(input.ungroundedCount));
  const neutralCount = input.includeNeutral ? 1 : 0;
  // Standard residential/single-phase neutral does not always count as CCC,
  // conservative MVP default counts neutral if selected (can be clarified in UI note).
  const totalCccs = ungroundedCount + neutralCount + Math.max(0, Math.round(input.extraCccs));

  // Step 1: Ampacity + Derating + 110.14(C) terminal cap
  const ampacityStep = calculateWireSize({
    loadAmps: input.loadAmps,
    isContinuous: input.isContinuous,
    material: input.material,
    insulationTempC: input.insulationTempC,
    terminalTempC: input.terminalTempC,
    ambientTempC: input.ambientTempC,
    currentCarryingConductors: totalCccs,
    isNipple: input.isNipple,
  });

  // Step 2: Voltage drop at actual operating load amps (NEC Informational Note practice)
  const reactanceGroup = necTable4.raceways[input.racewayType].reactanceGroup;
  const vdRec = recommendWireSizeForVoltageDrop(
    {
      voltage: input.voltage,
      currentAmps: input.loadAmps,
      oneWayLengthFt: input.oneWayLengthFt,
      material: input.material,
      phase: input.phase,
      method: input.vdMethod,
      conduitMaterial: reactanceGroup,
      powerFactor: input.powerFactor,
      maxBranchDropPct: input.targetDropPct,
    },
    ampacityStep.selectedSize,
    input.targetDropPct,
  );

  const finalPhaseWireSize = vdRec.recommendedSize;
  const vdAtDesignLoad = calculateVoltageDrop({
    voltage: input.voltage,
    currentAmps: ampacityStep.requiredAmpacity,
    oneWayLengthFt: input.oneWayLengthFt,
    wireSize: finalPhaseWireSize,
    material: input.material,
    phase: input.phase,
    method: input.vdMethod,
    conduitMaterial: reactanceGroup,
    powerFactor: input.powerFactor,
    maxBranchDropPct: input.targetDropPct,
  });

  // Step 3: Equipment Grounding Conductor (Table 250.122 + 250.122(B) proportional upsizing)
  let egcSize: WireSize | null = ampacityStep.minEgcSize;
  let egcUpsizedProportionally = false;
  let egcRatio = 1;
  if (input.includeEgc && egcSize && vdRec.upsizedForDrop) {
    const up = upsizeEgcProportionally(ampacityStep.selectedSize, finalPhaseWireSize, egcSize);
    egcSize = up.egcSize;
    egcUpsizedProportionally = up.upsized;
    egcRatio = up.ratio;
  }

  // Step 4: Build conduit bundle (phase + neutral + EGC)
  const entryMap = new Map<WireSize, number>();
  const addEntry = (size: WireSize, count: number) => {
    if (count <= 0) return;
    entryMap.set(size, (entryMap.get(size) ?? 0) + count);
  };
  addEntry(finalPhaseWireSize, ungroundedCount + neutralCount);
  if (input.includeEgc && egcSize) {
    addEntry(egcSize, 1);
  }
  const conduitEntries: WireBundleEntry[] = Array.from(entryMap.entries()).map(([size, count]) => ({
    size,
    count,
  }));

  const conduitStep =
    input.conduitTradeSize === 'auto'
      ? recommendMinConduitSize(input.racewayType, conduitEntries, input.isNipple)
      : calculateConduitFill({
          racewayType: input.racewayType,
          tradeSize: input.conduitTradeSize,
          entries: conduitEntries,
          isNipple: input.isNipple,
        });

  const allWarnings = [
    ...ampacityStep.warnings,
    ...(vdRec.upsizedForDrop
      ? [
          `Phase wire upsized from ${formatWireSize(ampacityStep.selectedSize)} to ${formatWireSize(finalPhaseWireSize)} to keep voltage drop ≤${input.targetDropPct}%.`,
        ]
      : []),
    ...(egcUpsizedProportionally && egcSize
      ? [
          `EGC proportionally upsized to ${formatWireSize(egcSize)} per NEC 250.122(B) (CM ratio ${egcRatio.toFixed(2)}×).`,
        ]
      : []),
    ...conduitStep.warnings,
  ];

  let overallStatus: 'PASS' | 'WARN' | 'FAIL' = 'PASS';
  if (!ampacityStep.fitsAmpacity || !conduitStep.passes || vdRec.result.status === 'FAIL') {
    overallStatus = 'FAIL';
  } else if (vdRec.result.status === 'WARN' || conduitStep.jamWarning) {
    overallStatus = 'WARN';
  }

  const egcLabel = input.includeEgc && egcSize ? ` | EGC: ${formatWireSize(egcSize)}` : '';
  const copyText = [
    `FieldAmp NEC Ref [${overallStatus}] — ${input.loadAmps}A (${input.isContinuous ? `${ampacityStep.requiredAmpacity.toFixed(1)}A cont.` : 'non-cont.'}), ${input.voltage}V ${input.phase}, ${input.oneWayLengthFt} ft ${input.material === 'copper' ? 'Cu' : 'Al'}`,
    `Wire: ${formatWireSize(finalPhaseWireSize)} THHN (${ampacityStep.effectiveTerminalTempC}°C term, ${ampacityStep.finalAmpacity.toFixed(1)}A base)${egcLabel} | OCPD: ${ampacityStep.recommendedOcpdAmps ?? '>400'}A`,
    `Voltage Drop: ${vdRec.result.voltageDropVolts.toFixed(2)}V (${vdRec.result.voltageDropPct.toFixed(2)}%) [${input.vdMethod}] | Conduit: ${conduitStep.tradeSize}" ${input.racewayType} (${conduitStep.fillPct.toFixed(1)}% / ${conduitStep.fillLimitPct}% max)`,
    `Ref estimate only — verify with licensed electrician, adopted NEC edition & local AHJ.`,
  ].join('\n');

  return {
    input,
    ampacityStep,
    voltageDropStep: vdRec.result,
    voltageDropAtDesignLoadPct: vdAtDesignLoad.voltageDropPct,
    finalPhaseWireSize,
    upsizedForVoltageDrop: vdRec.upsizedForDrop,
    egcSize,
    egcUpsizedProportionally,
    egcRatio,
    conduitEntries,
    conduitStep,
    overallStatus,
    allWarnings,
    copyText,
  };
}
