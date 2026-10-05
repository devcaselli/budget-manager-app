export type PayerType = 'STANDING' | 'TRANSIENT';

export interface Payer {
  readonly id: string;
  readonly name: string;
  readonly type: PayerType;
  readonly walletId: string | null;
  readonly subscriptionId: string | null;
  readonly paymentDate: string;
  /**
   * Owner-wide monthly total. Populated only by owner-wide endpoints
   * (`GET /payers`, `POST /payers`, `PATCH /payers/{id}`); `null` on
   * `GET /wallets/{walletId}/payers`.
   */
  readonly globalValue: number | null;
  /**
   * Monthly total exclusive to one wallet. Populated only by
   * `GET /wallets/{walletId}/payers`; `null` on owner-wide endpoints.
   */
  readonly walletValue: number | null;
  readonly activeShareAmount: number;
  readonly currency: string;
  readonly deleted: boolean;
}

export interface CreatePayerRequest {
  readonly name: string;
  readonly type: PayerType;
  readonly walletId?: string;
  readonly paymentDate: string;
  readonly subscriptionId?: string;
}

export interface PatchPayerRequest {
  readonly name?: string;
  readonly type?: PayerType;
  readonly walletId?: string;
  readonly paymentDate?: string;
  readonly subscriptionId?: string;
}
