import { calculateConduitFill, maxSameSizeConductors, recommendMinConduitSize } from '../lib/nec/conduitFill';
import type { RacewayType, WireSize } from '../lib/nec/schema';
import { formatWireSize, in2ToMm2 } from '../lib/nec/units';

export function initConduitCalc(root: HTMLElement): void {
  const $ = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T | null;

  const render = () => {
    const rw = ($<HTMLSelectElement>('#cf-rw')?.value || 'EMT') as RacewayType;
    const trade = $<HTMLSelectElement>('#cf-trade')?.value || '3/4';
    const w1 = ($<HTMLSelectElement>('#cf-w1')?.value || '12') as WireSize;
    const c1 = Math.max(0, Math.round(Number($<HTMLInputElement>('#cf-c1')?.value || 0)));
    const w2 = ($<HTMLSelectElement>('#cf-w2')?.value || '10') as WireSize;
    const c2 = Math.max(0, Math.round(Number($<HTMLInputElement>('#cf-c2')?.value || 0)));
    const nipple = Boolean($<HTMLInputElement>('#cf-nipple')?.checked);

    const card = $('#cf-card');
    const badge = $('#cf-badge');
    const fillOut = $('#cf-fill');
    const maxOut = $('#cf-max');
    const recOut = $('#cf-rec');
    const detail = $('#cf-detail');

    const entries = [
      { size: w1, count: c1 },
      ...(c2 > 0 ? [{ size: w2, count: c2 }] : []),
    ].filter((e) => e.count > 0);

    if (entries.length === 0) return;

    try {
      const res =
        trade === 'auto'
          ? recommendMinConduitSize(rw, entries, nipple)
          : calculateConduitFill({ racewayType: rw, tradeSize: trade, entries, isNipple: nipple });

      const status = !res.passes ? 'FAIL' : res.jamWarning ? 'WARN' : 'PASS';
      if (card) card.className = `result-sticky status-${status}`;
      if (badge) {
        badge.className = `status-badge ${status}`;
        badge.textContent = `${status === 'PASS' ? '✓' : status === 'WARN' ? '⚠' : '✕'} ${status}`;
      }
      if (fillOut) fillOut.textContent = `${res.fillPct.toFixed(1)}% / ${res.fillLimitPct}%`;
      if (recOut) recOut.textContent = `${res.tradeSize}" ${rw}`;

      if (maxOut) {
        if (entries.length === 1) {
          const sameMax = maxSameSizeConductors(rw, res.tradeSize, w1, nipple);
          maxOut.textContent = `${sameMax.maxCount}× ${formatWireSize(w1)}`;
        } else {
          maxOut.textContent = `${res.totalConductorCount} mixed wires`;
        }
      }

      if (detail) {
        const rows = res.breakdown
          .map((b) => `${b.count}× ${formatWireSize(b.size)} THHN (${b.eachAreaIn2.toFixed(4)} in² ea = ${b.subtotalAreaIn2.toFixed(4)} in²)`)
          .join('<br/>');
        detail.innerHTML = `
          <div class="formula-box">
            ${rows}<br/>
            Total Wire Area: ${res.usedAreaIn2.toFixed(4)} in² (${in2ToMm2(res.usedAreaIn2).toFixed(1)} mm²)<br/>
            ${res.tradeSize}" ${rw} Internal Area: ${res.conduitAreaIn2.toFixed(3)} in² → Max ${res.fillLimitPct}% = ${res.allowableAreaIn2.toFixed(4)} in²
            ${res.jamRatio !== null ? `<br/>Jam Ratio (D/d): ${res.jamRatio.toFixed(2)} ${res.jamWarning ? '— WARNING (2.8–3.2)' : '— OK'}` : ''}
          </div>
          ${res.warnings.length ? `<ul class="warning-list">${res.warnings.map((w) => `<li>${w}</li>`).join('')}</ul>` : '<p>No fill, Note 7, or jam-ratio warnings.</p>'}
        `;
      }
    } catch (e) {
      if (detail) detail.textContent = e instanceof Error ? e.message : 'Calculation error';
    }
  };

  root.querySelectorAll('select, input').forEach((el) => {
    el.addEventListener('change', render);
    el.addEventListener('input', render);
  });

  render();
}
