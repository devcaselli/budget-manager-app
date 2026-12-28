import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';

import { BulletService } from '@features/bullet/services/bullet.service';
import { ExpenseService } from '@features/expense/services/expense.service';
import { InstallmentService } from '@features/installment/services/installment.service';
import { SubscriptionService } from '@features/subscription/services/subscription.service';
import { WalletService } from '@features/wallet/services/wallet.service';
import { Wallet } from '@features/wallet/models/wallet';

import { DashboardPage } from './dashboard-page';

interface CycleFigures {
  installmentsCycleTotal: () => number;
  installmentsActiveCount: () => number;
  subsCurrentMonthAmount: () => number;
  subsSharePct: () => string;
  subsCurrentWalletSpent: () => number;
}

function wallet(effectiveMonth: string): Wallet {
  return {
    id: `wallet-${effectiveMonth}`,
    description: 'Main',
    budget: 1000,
    remaining: 500,
    startDate: `${effectiveMonth}-01`,
    closedDate: null,
    closed: false,
    effectiveMonth,
    state: 'PRODUCTION',
  };
}

const PAST = wallet('2026-09');
const PRESENT = wallet('2026-12');
const FUTURE = wallet('2027-03');

const OLD = wallet('2025-03');
const TWIN = { ...PRESENT, id: 'wallet-twin' };

const EXPENSES = [
  { walletId: OLD.id, cost: 600, purchaseDate: '2025-03-10' },
  { walletId: PAST.id, cost: 10, purchaseDate: '2026-09-10' },
  { walletId: PRESENT.id, cost: 20, purchaseDate: '2026-12-01' },
  { walletId: TWIN.id, cost: 40, purchaseDate: '2026-12-02' },
  { walletId: FUTURE.id, cost: 70, purchaseDate: '2026-12-03' },
];

const EXPECTED = [
  { selected: PAST, total: 0, count: 0, subs: 0, pct: '0.0', spent: 10 },
  { selected: PRESENT, total: 150, count: 2, subs: 30, pct: '3.0', spent: 20 },
  { selected: FUTURE, total: 100, count: 1, subs: 45, pct: '4.5', spent: 70 },
];

describe('DashboardPage — cycle figures follow the wallet month', () => {
  let selectedWallet$: BehaviorSubject<Wallet | null>;
  let expenses$: BehaviorSubject<readonly (typeof EXPENSES)[number][]>;

  function read(page: CycleFigures) {
    return {
      total: page.installmentsCycleTotal(),
      count: page.installmentsActiveCount(),
      subs: page.subsCurrentMonthAmount(),
      pct: page.subsSharePct(),
      spent: page.subsCurrentWalletSpent(),
    };
  }

  function createPage(): CycleFigures {
    const fixture = TestBed.createComponent(DashboardPage);
    fixture.detectChanges();
    return fixture.componentInstance as unknown as CycleFigures;
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    selectedWallet$ = new BehaviorSubject<Wallet | null>(null);
    expenses$ = new BehaviorSubject<readonly (typeof EXPENSES)[number][]>([]);

    TestBed.configureTestingModule({
      imports: [DashboardPage],
      providers: [
        {
          provide: WalletService,
          useValue: { selectedWallet$, wallets$: new BehaviorSubject([OLD, PAST, PRESENT, TWIN, FUTURE]) },
        },
        {
          provide: BulletService,
          useValue: { bullets$: new BehaviorSubject([]), loadByWalletId: vi.fn() },
        },
        {
          provide: ExpenseService,
          useValue: {
            expenses$,
            // /expenses/mine is cut at 12 months: the old wallet is not in it.
            allExpenses$: new BehaviorSubject(EXPENSES.filter((e) => e.walletId !== OLD.id)),
            loading$: new BehaviorSubject(false),
            loadMine: vi.fn(),
            loadByWalletId: vi.fn((walletId: string | null) =>
              expenses$.next(EXPENSES.filter((e) => e.walletId === walletId)),
            ),
          },
        },
        {
          provide: InstallmentService,
          useValue: {
            allInstallments$: new BehaviorSubject([
              {
                sourceEffectiveMonth: '2026-10',
                lastInstallmentDate: '2027-07',
                installmentValue: 100,
              },
              {
                sourceEffectiveMonth: '2026-12',
                lastInstallmentDate: '2026-12',
                installmentValue: 50,
              },
            ]),
            loadByWalletId: vi.fn(),
          },
        },
        {
          provide: SubscriptionService,
          useValue: {
            subscriptions$: new BehaviorSubject([
              {
                startMonth: '2026-11',
                endMonth: null,
                versions: [
                  { effectiveMonth: '2026-11', amount: 30 },
                  { effectiveMonth: '2027-01', amount: 45 },
                ],
              },
            ]),
            loadSubscriptions: vi.fn(),
          },
        },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // Same expectations under both clocks: the browser date must not matter.
  describe.each(['2026-12-15T12:00:00', '2031-05-15T12:00:00'])('with the clock at %s', (now) => {
    beforeEach(() => vi.setSystemTime(new Date(now)));

    it.each(EXPECTED)(
      'computes the $selected.effectiveMonth wallet cycle',
      ({ selected, ...figures }) => {
        selectedWallet$.next(selected);

        expect(read(createPage())).toEqual(figures);
      },
    );

    it('recomputes when the wallet is switched, without recreating the page', () => {
      selectedWallet$.next(PRESENT);
      const page = createPage();

      for (const { selected, ...figures } of EXPECTED) {
        selectedWallet$.next(selected);
        TestBed.tick();
        expect(read(page)).toEqual(figures);
      }
    });
  });

  it('sums the spend of a wallet older than the 12-month expense window', () => {
    selectedWallet$.next(OLD);

    expect(createPage().subsCurrentWalletSpent()).toBe(600);
  });

  it('keeps wallets of the same month apart', () => {
    selectedWallet$.next(PRESENT);
    const page = createPage();
    expect(page.subsCurrentWalletSpent()).toBe(20);

    selectedWallet$.next(TWIN);
    TestBed.tick();

    expect(page.subsCurrentWalletSpent()).toBe(40);
  });

  it('ignores the previous wallet expenses while the next list is loading', () => {
    selectedWallet$.next(PRESENT);
    const page = createPage();

    selectedWallet$.next(TWIN);

    expect(page.subsCurrentWalletSpent()).toBe(0);
  });

  it("sums only the owner's part of a split installment, else the face value", () => {
    const installments$ = TestBed.inject(InstallmentService).allInstallments$ as BehaviorSubject<
      readonly unknown[]
    >;
    const month = { sourceEffectiveMonth: '2026-12', lastInstallmentDate: '2026-12' };
    installments$.next([
      { ...month, installmentValue: 100, effectiveInstallmentValue: 40 },
      { ...month, installmentValue: 50 },
    ]);
    selectedWallet$.next(PRESENT);

    expect(createPage().installmentsCycleTotal()).toBe(90);
  });

  it('falls back to the browser month while no wallet is selected', () => {
    vi.setSystemTime(new Date('2027-01-15T12:00:00'));

    expect(read(createPage())).toEqual({
      total: 100,
      count: 1,
      subs: 45,
      pct: '0.0',
      spent: 0,
    });
  });
});
