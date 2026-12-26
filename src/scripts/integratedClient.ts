import {
  PRESETS,
  calculateIntegrated,
  type IntegratedCalcInput,
} from '../lib/nec/integrated';
import type {
  Material,
  PhaseType,
  RacewayType,
  TempRatingC,
} from '../lib/nec/schema';
import type { VoltageDropMethod } from '../lib/nec/voltageDrop';
import { formatWireSize, ftToM, in2ToMm2 } from '../lib/nec/units';

function numParam(params: URLSearchParams, key: string, fallback: number): number {
  const raw = params.get(key);
  if (raw === null) return fallback;
  const val = Number(raw);
  return Number.isFinite(val) ? val : fallback;
}

function readInitialInput(defaultPreset: string): IntegratedCalcInput {
  const base = PRESETS[defaultPreset]?.input ?? PRESETS['ev-charger-48a'].input;
  const params = new URLSearchParams(window.location.search);
  if (!params.has('amps') && !params.has('preset')) return { ...base };

  const presetKey = params.get('preset');
  const start = presetKey && PRESETS[presetKey] ? PRESETS[presetKey].input : base;

  const phaseRaw = params.get('phase');
  const phase: PhaseType = phaseRaw === 'dc' || phaseRaw === '1ph' || phaseRaw === '3ph' ? phaseRaw : start.phase;

  const matRaw = params.get('mat');
  const material: Material = matRaw === 'copper' || matRaw === 'aluminum' ? matRaw : start.material;

  const termRaw = numParam(params, 'term', start.terminalTempC);
  const terminalTempC: TempRatingC = termRaw === 60 || termRaw === 75 || termRaw === 90 ? termRaw : start.terminalTempC;

  const insRaw = numParam(params, 'ins', start.insulationTempC);
  const insulationTempC: TempRatingC = insRaw === 60 || insRaw === 75 || insRaw === 90 ? insRaw : start.insulationTempC;

  const rwRaw = params.get('rw');
  const racewayType: RacewayType = rwRaw === 'EMT' || rwRaw === 'PVC40' || rwRaw === 'RMC' ? rwRaw : start.racewayType;

  const methodRaw = params.get('method');
  const vdMethod: VoltageDropMethod =
    methodRaw === 'table8-k' || methodRaw === 'table8-dc' || methodRaw === 'table9-ac'
      ? methodRaw
      : start.vdMethod;

  return {
    loadAmps: Math.max(1, numParam(params, 'amps', start.loadAmps)),
    voltage: Math.max(1, numParam(params, 'v', start.voltage)),
    phase,
    isContinuous: params.has('cont') ? params.get('cont') === '1' : start.isContinuous,
    material,
    insulationTempC,
    terminalTempC,
    ambientTempC: Math.min(85, Math.max(-40, numParam(params, 'amb', start.ambientTempC))),
    oneWayLengthFt: Math.max(0, numParam(params, 'len', start.oneWayLengthFt)),
    targetDropPct: Math.min(10, Math.max(0.5, numParam(params, 'maxvd', start.targetDropPct))),
    powerFactor: Math.min(1, Math.max(0.1, numParam(params, 'pf', start.powerFactor))),
    vdMethod,
    racewayType,
    conduitTradeSize: params.get('csize') || start.conduitTradeSize,
    ungroundedCount: Math.max(1, Math.min(12, Math.round(numParam(params, 'hot', start.ungroundedCount)))),
    includeNeutral: params.has('neu') ? params.get('neu') === '1' : start.includeNeutral,
    includeEgc: params.has('egc') ? params.get('egc') === '1' : start.includeEgc,
    extraCccs: Math.max(0, Math.min(40, Math.round(numParam(params, 'xccc', start.extraCccs)))),
    isNipple: params.has('nip') ? params.get('nip') === '1' : start.isNipple,
  };
}

function serializeQuery(input: IntegratedCalcInput): string {
  const p = new URLSearchParams();
  p.set('amps', String(input.loadAmps));
  p.set('v', String(input.voltage));
  p.set('phase', input.phase);
  p.set('cont', input.isContinuous ? '1' : '0');
  p.set('mat', input.material);
  p.set('ins', String(input.insulationTempC));
  p.set('term', String(input.terminalTempC));
  p.set('amb', String(input.ambientTempC));
  p.set('len', String(input.oneWayLengthFt));
  p.set('maxvd', String(input.targetDropPct));
  p.set('pf', String(input.powerFactor));
  p.set('method', input.vdMethod);
  p.set('rw', input.racewayType);
  p.set('csize', input.conduitTradeSize);
  p.set('hot', String(input.ungroundedCount));
  p.set('neu', input.includeNeutral ? '1' : '0');
  p.set('egc', input.includeEgc ? '1' : '0');
  p.set('xccc', String(input.extraCccs));
  p.set('nip', input.isNipple ? '1' : '0');
  return `?${p.toString()}`;
}

export function initIntegratedCalc(root: HTMLElement): void {
  const defaultPreset = root.dataset.defaultPreset || 'ev-charger-48a';
  let state: IntegratedCalcInput = readInitialInput(defaultPreset);
  let lastCopyText = '';

  const $ = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T | null;

  const setVal = (id: string, value: string | number) => {
    const el = $<HTMLInputElement | HTMLSelectElement>(`#${id}`);
    if (el) el.value = String(value);
  };

  const setChecked = (id: string, checked: boolean) => {
    const el = $<HTMLInputElement>(`#${id}`);
    if (el) el.checked = checked;
  };

  const syncChips = (group: string, activeValue: string) => {
    root.querySelectorAll<HTMLButtonElement>(`[data-chip-group="${group}"]`).forEach((btn) => {
      const isMatch = btn.dataset.value === activeValue;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
    });
  };

  const syncInputsFromState = () => {
    setVal('fa-amps', state.loadAmps);
    setVal('fa-voltage', state.voltage);
    setVal('fa-length', state.oneWayLengthFt);
    setVal('fa-ambient', state.ambientTempC);
    setVal('fa-pf', state.powerFactor);
    setVal('fa-method', state.vdMethod);
    setVal('fa-raceway', state.racewayType);
    setVal('fa-csize', state.conduitTradeSize);
    setVal('fa-ins', state.insulationTempC);
    setVal('fa-hot', state.ungroundedCount);
    setVal('fa-xccc', state.extraCccs);
    setChecked('fa-cont', state.isContinuous);
    setChecked('fa-neu', state.includeNeutral);
    setChecked('fa-egc', state.includeEgc);
    setChecked('fa-nipple', state.isNipple);
    syncChips('phase', state.phase);
    syncChips('material', state.material);
    syncChips('terminal', String(state.terminalTempC));
    syncChips('maxvd', String(state.targetDropPct));
    syncChips('voltage', String(state.voltage));
  };

  const render = () => {
    const card = $('#fa-result-card');
    const badge = $('#fa-status-badge');
    const outWire = $('#fa-out-wire');
    const outWireSub = $('#fa-out-wire-sub');
    const outVd = $('#fa-out-vd');
    const outVdSub = $('#fa-out-vd-sub');
    const outConduit = $('#fa-out-conduit');
    const outConduitSub = $('#fa-out-conduit-sub');
    const breakdown = $('#fa-formula-breakdown');
    const errorBox = $('#fa-error');

    try {
      const res = calculateIntegrated(state);
      lastCopyText = res.copyText;
      if (errorBox) {
        errorBox.hidden = true;
        errorBox.textContent = '';
      }

      if (card) {
        card.classList.remove('status-PASS', 'status-WARN', 'status-FAIL');
        card.classList.add(`status-${res.overallStatus}`);
      }
      if (badge) {
        badge.className = `status-badge ${res.overallStatus}`;
        const icon = res.overallStatus === 'PASS' ? '✓' : res.overallStatus === 'WARN' ? '⚠' : '✕';
        badge.textContent = `${icon} ${res.overallStatus}`;
      }

      const matShort = state.material === 'copper' ? 'Cu' : 'Al';
      if (outWire) outWire.textContent = `${formatWireSize(res.finalPhaseWireSize)} ${matShort}`;
      if (outWireSub) {
        const egcTxt = state.includeEgc && res.egcSize ? ` · EGC ${formatWireSize(res.egcSize)}` : '';
        outWireSub.textContent = `OCPD ${res.ampacityStep.recommendedOcpdAmps ?? '>400'}A${egcTxt}`;
      }

      if (outVd) outVd.textContent = `${res.voltageDropStep.voltageDropPct.toFixed(2)}%`;
      if (outVdSub) {
        outVdSub.textContent = `${res.voltageDropStep.voltageDropVolts.toFixed(2)}V (${res.voltageDropStep.voltageAtLoad.toFixed(1)}V at load)`;
      }

      if (outConduit) outConduit.textContent = `${res.conduitStep.tradeSize}" ${state.racewayType}`;
      if (outConduitSub) {
        outConduitSub.textContent = `${res.conduitStep.fillPct.toFixed(1)}% fill (max ${res.conduitStep.fillLimitPct}%)`;
      }

      if (breakdown) {
        const lengthM = ftToM(state.oneWayLengthFt).toFixed(1);
        const areaMm2 = in2ToMm2(res.conduitStep.usedAreaIn2).toFixed(1);
        const bundleTxt = res.conduitStep.breakdown
          .map((b) => `${b.count}× ${formatWireSize(b.size)} (${b.subtotalAreaIn2.toFixed(4)} in²)`)
          .join(' + ');

        const warningsHtml =
          res.allWarnings.length > 0
            ? `<ul class="warning-list">${res.allWarnings.map((w) => `<li>${w}</li>`).join('')}</ul>`
            : `<p>No derating, terminal cap, fill, or jam-ratio warnings triggered.</p>`;

        breakdown.innerHTML = `
          <div><strong>1. Ampacity &amp; Derating (Table 310.16 + 310.15 + 110.14(C))</strong></div>
          <div class="formula-box">
            Required: ${state.loadAmps}A ${state.isContinuous ? '× 1.25 (continuous)' : '× 1.00 (non-cont.)'} = ${res.ampacityStep.requiredAmpacity.toFixed(1)}A<br/>
            Base (${formatWireSize(res.ampacityStep.selectedSize)} ${state.insulationTempC}°C): ${res.ampacityStep.baseAmpacityAtInsulationTemp}A × ${res.ampacityStep.ambientFactor} (ambient ${state.ambientTempC}°C) × ${res.ampacityStep.cccAdjustmentFactor} (CCC) = ${res.ampacityStep.deratedAmpacity.toFixed(1)}A<br/>
            Terminal cap (${res.ampacityStep.effectiveTerminalTempC}°C): ${res.ampacityStep.terminalLimitedAmpacity}A → Usable: ${res.ampacityStep.finalAmpacity.toFixed(1)}A
          </div>
          <div><strong>2. Voltage Drop (${res.voltageDropStep.method}, ${state.oneWayLengthFt} ft / ${lengthM} m one-way)</strong></div>
          <div class="formula-box">
            ${res.voltageDropStep.formulaDisplay}<br/>
            At operating ${state.loadAmps}A: ${res.voltageDropStep.voltageDropVolts.toFixed(2)}V (${res.voltageDropStep.voltageDropPct.toFixed(2)}%) — Ref at ${res.ampacityStep.requiredAmpacity.toFixed(1)}A design: ${res.voltageDropAtDesignLoadPct.toFixed(2)}%
          </div>
          <div><strong>3. Conduit Fill (Ch.9 Table 1/4/5)</strong></div>
          <div class="formula-box">
            ${bundleTxt} = ${res.conduitStep.usedAreaIn2.toFixed(4)} in² (${areaMm2} mm²)<br/>
            ${res.conduitStep.tradeSize}" ${state.racewayType}: ${res.conduitStep.conduitAreaIn2.toFixed(3)} in² × ${res.conduitStep.fillLimitPct}% = ${res.conduitStep.allowableAreaIn2.toFixed(4)} in² max (${res.conduitStep.fillPct.toFixed(1)}% used)
            ${res.conduitStep.jamRatio !== null ? `<br/>Jam Ratio (D/d): ${res.conduitStep.jamRatio.toFixed(2)} ${res.conduitStep.jamWarning ? '— WARNING (2.8–3.2)' : '— OK'}` : ''}
          </div>
          <div><strong>Notes &amp; Warnings</strong></div>
          ${warningsHtml}
        `;
      }
    } catch (err) {
      if (errorBox) {
        errorBox.hidden = false;
        errorBox.textContent = err instanceof Error ? err.message : 'Invalid input parameter.';
      }
    }
  };

  // Wire preset buttons
  root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.preset!;
      if (!PRESETS[key]) return;
      state = { ...PRESETS[key].input };
      root.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      syncInputsFromState();
      render();
    });
  });

  // Wire chip buttons
  root.querySelectorAll<HTMLButtonElement>('[data-chip-group]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const group = btn.dataset.chipGroup!;
      const value = btn.dataset.value!;
      if (group === 'phase') state.phase = value as PhaseType;
      if (group === 'material') state.material = value as Material;
      if (group === 'terminal') state.terminalTempC = Number(value) as TempRatingC;
      if (group === 'maxvd') state.targetDropPct = Number(value);
      if (group === 'voltage') {
        state.voltage = Number(value);
        setVal('fa-voltage', state.voltage);
      }
      syncChips(group, value);
      render();
    });
  });

  // Wire stepper buttons
  root.querySelectorAll<HTMLButtonElement>('[data-step-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.stepTarget!;
      const delta = Number(btn.dataset.stepDelta || 0);
      if (target === 'fa-amps') {
        state.loadAmps = Math.max(1, state.loadAmps + delta);
        setVal('fa-amps', state.loadAmps);
      } else if (target === 'fa-length') {
        state.oneWayLengthFt = Math.max(0, state.oneWayLengthFt + delta);
        setVal('fa-length', state.oneWayLengthFt);
      }
      render();
    });
  });

  const bindNum = (id: string, fn: (v: number) => void) => {
    const el = $<HTMLInputElement>(`#${id}`);
    el?.addEventListener('input', () => {
      const v = Number(el.value);
      if (Number.isFinite(v)) {
        fn(v);
        render();
      }
    });
  };

  const bindSelect = (id: string, fn: (v: string) => void) => {
    const el = $<HTMLSelectElement>(`#${id}`);
    el?.addEventListener('change', () => {
      fn(el.value);
      render();
    });
  };

  const bindCheck = (id: string, fn: (checked: boolean) => void) => {
    const el = $<HTMLInputElement>(`#${id}`);
    el?.addEventListener('change', () => {
      fn(el.checked);
      render();
    });
  };

  bindNum('fa-amps', (v) => { state.loadAmps = Math.max(1, v); });
  bindNum('fa-voltage', (v) => { state.voltage = Math.max(1, v); syncChips('voltage', String(v)); });
  bindNum('fa-length', (v) => { state.oneWayLengthFt = Math.max(0, v); });
  bindNum('fa-ambient', (v) => { state.ambientTempC = v; });
  bindNum('fa-pf', (v) => { state.powerFactor = v; });
  bindNum('fa-hot', (v) => { state.ungroundedCount = Math.max(1, Math.round(v)); });
  bindNum('fa-xccc', (v) => { state.extraCccs = Math.max(0, Math.round(v)); });

  bindSelect('fa-method', (v) => { state.vdMethod = v as VoltageDropMethod; });
  bindSelect('fa-raceway', (v) => { state.racewayType = v as RacewayType; });
  bindSelect('fa-csize', (v) => { state.conduitTradeSize = v; });
  bindSelect('fa-ins', (v) => { state.insulationTempC = Number(v) as TempRatingC; });

  bindCheck('fa-cont', (c) => { state.isContinuous = c; });
  bindCheck('fa-neu', (c) => { state.includeNeutral = c; });
  bindCheck('fa-egc', (c) => { state.includeEgc = c; });
  bindCheck('fa-nipple', (c) => { state.isNipple = c; });

  // 1-tap Copy Result
  const copyBtn = $<HTMLButtonElement>('#fa-copy-btn');
  copyBtn?.addEventListener('click', async () => {
    if (!lastCopyText) return;
    try {
      await navigator.clipboard.writeText(lastCopyText);
      const orig = copyBtn.textContent;
      copyBtn.textContent = '✓ Copied!';
      setTimeout(() => { copyBtn.textContent = orig; }, 1800);
    } catch {
      window.prompt('Copy result text:', lastCopyText);
    }
  });

  // 1-tap Share Link
  const shareBtn = $<HTMLButtonElement>('#fa-share-btn');
  shareBtn?.addEventListener('click', async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}${serializeQuery(state)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      const orig = shareBtn.textContent;
      shareBtn.textContent = '✓ Link Copied!';
      setTimeout(() => { shareBtn.textContent = orig; }, 1800);
    } catch {
      window.prompt('Share this link:', shareUrl);
    }
  });

  syncInputsFromState();
  render();
}
