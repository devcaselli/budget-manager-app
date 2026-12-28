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

const EXPECTED = [
  { selected: PAST, total: 0, count: 0, subs: 0, pct: '0.0', spent: 10 },
  { selected: PRESENT, total: 150, count: 2, subs: 30, pct: '3.0', spent: 20 },
  { selected: FUTURE, total: 100, count: 1, subs: 45, pct: '4.5', spent: 70 },
];

describe('DashboardPage — cycle figures follow the wallet month', () => {
  let selectedWallet$: BehaviorSubject<Wallet | null>;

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

    TestBed.configureTestingModule({
      imports: [DashboardPage],
      providers: [
        {
          provide: WalletService,
          useValue: { selectedWallet$, wallets$: new BehaviorSubject([PAST, PRESENT, FUTURE]) },
        },
        {
          provide: BulletService,
          useValue: { bullets$: new BehaviorSubject([]), loadByWalletId: vi.fn() },
        },
        {
          provide: ExpenseService,
          useValue: {
            expenses$: new BehaviorSubject([]),
            allExpenses$: new BehaviorSubject(
              [
                { walletId: PAST.id, cost: 10 },
                { walletId: PRESENT.id, cost: 20 },
                { walletId: FUTURE.id, cost: 70 },
              ].map((e) => ({ ...e, purchaseDate: '2026-12-01' })),
            ),
            loading$: new BehaviorSubject(false),
            loadMine: vi.fn(),
            loadByWalletId: vi.fn(),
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
        expect(read(page)).toEqual(figures);
      }
    });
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
