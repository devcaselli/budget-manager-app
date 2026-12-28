import { assertNever } from '@shared/utils/assert-never';

import { ShareSplitSource } from '../models/share-split-source';

export interface SplitBasis {
  /** Amount the user splits. */
  readonly typedOver: number;
  /** `totalAmount` sent to the API. */
  readonly total: number;
}

export interface SplitTotals {
  readonly payer: number;
  readonly owner: number;
}

export function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

export function splitBasisOf(source: ShareSplitSource): SplitBasis {
  switch (source.sourceType) {
    case 'EXPENSE':
      return { typedOver: source.cost, total: source.cost };
    case 'INSTALLMENT':
      return { typedOver: source.installmentValue, total: source.originalValue };
    case 'SUBSCRIPTION':
      return { typedOver: source.visibleAmount, total: source.registeredAmount };
    default:
      return assertNever(source);
  }
}

/**
 * Carries the proportion typed over `typedOver` to the API total. Paying the whole typed
 * amount yields exactly `total`, and the owner side is always the subtraction, so both sides
 * add up to the total.
 */
export function splitTotals({ typedOver, total }: SplitBasis, amount: number): SplitTotals {
  let payer = amount;
  if (typedOver !== total) {
    payer = amount >= typedOver ? total : roundCents((total * amount) / typedOver);
  }
  return { payer, owner: Math.max(roundCents(total - payer), 0) };
}
