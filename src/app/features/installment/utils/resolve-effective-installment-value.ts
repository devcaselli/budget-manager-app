import { Installment } from '../models/installment';

/** The owner's part of one charge; falls back to the face value when the backend sends none. */
export function resolveEffectiveInstallmentValue(inst: Installment): number {
  return Number.isFinite(inst.effectiveInstallmentValue)
    ? inst.effectiveInstallmentValue
    : inst.installmentValue;
}
