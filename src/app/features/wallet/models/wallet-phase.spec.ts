import { Wallet } from './wallet';
import {
  nextWalletTransition,
  WALLET_PHASE_LABEL,
  WALLET_PHASE_PILL_CLASS,
  WalletOperation,
  WalletPhase,
  walletAllows,
  walletPhaseOf,
} from './wallet-phase';

const PHASES: readonly WalletPhase[] = ['PREVIEW', 'OPEN', 'CLOSED', 'REVIEW', 'COMPLETED'];
const OPERATIONS: readonly WalletOperation[] = [
  'MANAGE_ITEMS',
  'MANAGE_PREVIEW_SUBSCRIPTIONS',
  'MANAGE_PAYMENTS',
  'MANAGE_BUDGET',
  'MANAGE_SCHEDULE',
];

describe('walletPhaseOf', () => {
  const cases: readonly [Pick<Wallet, 'state' | 'closed'>, WalletPhase][] = [
    [{ state: 'PREVIEW', closed: false }, 'PREVIEW'],
    [{ state: 'PRODUCTION', closed: false }, 'OPEN'],
    [{ state: 'PRODUCTION', closed: true }, 'CLOSED'],
    [{ state: 'REVIEW', closed: true }, 'REVIEW'],
    [{ state: 'REVIEW', closed: false }, 'REVIEW'],
    [{ state: 'COMPLETED', closed: true }, 'COMPLETED'],
  ];

  it.each(cases)('derives the phase of %o as %s', (wallet, expected) => {
    expect(walletPhaseOf(wallet)).toBe(expected);
  });
});

describe('walletAllows', () => {
  // Rows follow OPERATIONS order: ITEMS, PREVIEW_SUBSCRIPTIONS, PAYMENTS, BUDGET, SCHEDULE.
  const matrix: Readonly<Record<WalletPhase, readonly boolean[]>> = {
    OPEN: [true, true, true, true, true],
    CLOSED: [false, false, false, false, false],
    REVIEW: [true, false, true, false, false],
    COMPLETED: [false, false, false, false, false],
    PREVIEW: [false, true, false, true, true],
  };

  const cases = PHASES.flatMap((phase) =>
    OPERATIONS.map((operation, index): [WalletPhase, WalletOperation, boolean] => [
      phase,
      operation,
      matrix[phase][index],
    ]),
  );

  it.each(cases)('phase %s / operation %s => %s', (phase, operation, expected) => {
    expect(walletAllows(phase, operation)).toBe(expected);
  });

  it('covers the full 5x5 matrix', () => {
    expect(cases).toHaveLength(25);
  });
});

describe('nextWalletTransition', () => {
  it('moves CLOSED to REVIEW with a state-only patch', () => {
    expect(nextWalletTransition('CLOSED')).toEqual({
      target: 'REVIEW',
      request: { state: 'REVIEW' },
    });
  });

  it('moves REVIEW to COMPLETED with a state-only patch', () => {
    expect(nextWalletTransition('REVIEW')).toEqual({
      target: 'COMPLETED',
      request: { state: 'COMPLETED' },
    });
  });

  it.each<WalletPhase>(['PREVIEW', 'OPEN', 'COMPLETED'])('has no generic transition for %s', (phase) => {
    expect(nextWalletTransition(phase)).toBeNull();
  });
});

describe('phase presentation maps', () => {
  it.each(PHASES)('has a label and a pill class for %s', (phase) => {
    expect(WALLET_PHASE_LABEL[phase]).toBeTruthy();
    expect(WALLET_PHASE_PILL_CLASS[phase]).toMatch(/^ew-pill--/);
  });
});
