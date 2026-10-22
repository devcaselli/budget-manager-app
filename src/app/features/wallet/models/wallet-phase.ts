import { assertNever } from '@shared/utils/assert-never';

import { PatchWalletRequest, Wallet } from './wallet';

/**
 * User-facing lifecycle phase of a wallet. The API only exposes `state` + `closed`;
 * the phase is derived from both (mirrors the backend `WalletPhase.of`).
 */
export type WalletPhase = 'PREVIEW' | 'OPEN' | 'CLOSED' | 'REVIEW' | 'COMPLETED';

export type WalletOperation =
  | 'MANAGE_ITEMS'
  | 'MANAGE_PREVIEW_SUBSCRIPTIONS'
  | 'MANAGE_PAYMENTS'
  | 'MANAGE_BUDGET'
  | 'MANAGE_SCHEDULE';

export interface WalletTransition {
  readonly target: 'REVIEW' | 'COMPLETED';
  readonly request: PatchWalletRequest;
}

export function walletPhaseOf(wallet: Pick<Wallet, 'state' | 'closed'>): WalletPhase {
  switch (wallet.state) {
    case 'PREVIEW':
      return 'PREVIEW';
    case 'PRODUCTION':
      return wallet.closed ? 'CLOSED' : 'OPEN';
    case 'REVIEW':
      return 'REVIEW';
    case 'COMPLETED':
      return 'COMPLETED';
    default:
      return assertNever(wallet.state);
  }
}

const WALLET_PHASE_OPERATIONS: Readonly<Record<WalletPhase, ReadonlySet<WalletOperation>>> = {
  PREVIEW: new Set<WalletOperation>([
    'MANAGE_PREVIEW_SUBSCRIPTIONS',
    'MANAGE_BUDGET',
    'MANAGE_SCHEDULE',
  ]),
  OPEN: new Set<WalletOperation>([
    'MANAGE_ITEMS',
    'MANAGE_PREVIEW_SUBSCRIPTIONS',
    'MANAGE_PAYMENTS',
    'MANAGE_BUDGET',
    'MANAGE_SCHEDULE',
  ]),
  CLOSED: new Set<WalletOperation>(),
  REVIEW: new Set<WalletOperation>(['MANAGE_ITEMS', 'MANAGE_PAYMENTS']),
  COMPLETED: new Set<WalletOperation>(),
};

export function walletAllows(phase: WalletPhase, operation: WalletOperation): boolean {
  return WALLET_PHASE_OPERATIONS[phase].has(operation);
}

const REVIEW_TRANSITION: WalletTransition = { target: 'REVIEW', request: { state: 'REVIEW' } };
const COMPLETE_TRANSITION: WalletTransition = {
  target: 'COMPLETED',
  request: { state: 'COMPLETED' },
};

/**
 * Next forward step for phases whose transition is a plain `{ state }` patch.
 * OPEN → REVIEW is intentionally absent: it also stamps `closed`/`closedDate`
 * and is handled by the wallet page's "Send to review" flow.
 */
export function nextWalletTransition(phase: WalletPhase): WalletTransition | null {
  switch (phase) {
    case 'CLOSED':
      return REVIEW_TRANSITION;
    case 'REVIEW':
      return COMPLETE_TRANSITION;
    case 'PREVIEW':
    case 'OPEN':
    case 'COMPLETED':
      return null;
    default:
      return assertNever(phase);
  }
}

export const WALLET_PHASE_LABEL: Readonly<Record<WalletPhase, string>> = {
  PREVIEW: 'Preview',
  OPEN: 'Open',
  CLOSED: 'Closed',
  REVIEW: 'In review',
  COMPLETED: 'Completed',
};

export const WALLET_PHASE_PILL_CLASS: Readonly<Record<WalletPhase, string>> = {
  PREVIEW: 'ew-pill--preview',
  OPEN: 'ew-pill--prod',
  CLOSED: 'ew-pill--closed',
  REVIEW: 'ew-pill--open',
  COMPLETED: 'ew-pill--done',
};
