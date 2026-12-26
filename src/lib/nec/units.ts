import type { WireSize } from './schema';

export const FT_PER_M = 3.280839895;
export const MM2_PER_IN2 = 645.16;
export const MM_PER_IN = 25.4;

export function ftToM(ft: number): number {
  return ft / FT_PER_M;
}

export function mToFt(m: number): number {
  return m * FT_PER_M;
}

export function in2ToMm2(in2: number): number {
  return in2 * MM2_PER_IN2;
}

export function inToMm(inches: number): number {
  return inches * MM_PER_IN;
}

export function cToF(tempC: number): number {
  return (tempC * 9) / 5 + 32;
}

export function fToC(tempF: number): number {
  return ((tempF - 32) * 5) / 9;
}

export function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function formatWireSize(size: WireSize): string {
  const num = Number(size);
  if (!Number.isNaN(num) && num >= 250) {
    return `${size} kcmil`;
  }
  return `${size} AWG`;
}
