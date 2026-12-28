interface SplitSourceBase {
  readonly id: string;
  readonly name: string;
  readonly currency: string;
}

/**
 * What the split dialog is splitting. Each type differs in which amount the user types over
 * and which total the API validates `totalAmount` against.
 */
export type ShareSplitSource =
  | (SplitSourceBase & { readonly sourceType: 'EXPENSE'; readonly cost: number })
  | (SplitSourceBase & {
      readonly sourceType: 'INSTALLMENT';
      /** Whole purchase: the API's total for an installment. */
      readonly originalValue: number;
      /** Full monthly charge: what the user types over. */
      readonly installmentValue: number;
    })
  | (SplitSourceBase & {
      readonly sourceType: 'SUBSCRIPTION';
      /** Price in the selected wallet's month: what the user sees and types over. */
      readonly visibleAmount: number;
      /** Price in today's month: the API's total for a subscription. */
      readonly registeredAmount: number;
    });
