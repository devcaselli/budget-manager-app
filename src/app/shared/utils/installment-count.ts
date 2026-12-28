export interface InstallmentCount {
  /** Charges strictly before the reference month. */
  readonly previous: number;
  /** Charges up to and including the reference month. */
  readonly elapsed: number;
  /** Charges after the reference month. */
  readonly remaining: number;
}

/** Both month arguments are `YYYY-MM`. Every count is clamped to `[0, installmentNumber]`. */
export function countInstallments(
  sourceEffectiveMonth: string,
  installmentNumber: number,
  referenceMonth: string,
): InstallmentCount {
  const offset = toMonthIndex(referenceMonth) - toMonthIndex(sourceEffectiveMonth);
  const clamp = (count: number): number => Math.min(Math.max(count, 0), installmentNumber);
  const elapsed = clamp(offset + 1);

  return { previous: clamp(offset), elapsed, remaining: installmentNumber - elapsed };
}

function toMonthIndex(monthKey: string): number {
  const [year, month] = monthKey.split('-').map(Number);
  return year * 12 + month;
}
