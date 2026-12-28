import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, of } from 'rxjs';

import { BulletService } from '@features/bullet/services/bullet.service';
import { ExpenseService } from '@features/expense/services/expense.service';
import { ShareService } from '@features/share/services/share.service';
import { InstallmentService } from '@features/installment/services/installment.service';
import { SubscriptionService } from '@features/subscription/services/subscription.service';
import { WalletService } from '@features/wallet/services/wallet.service';
import { Wallet } from '@features/wallet/models/wallet';
import { CreditCardService } from '@features/credit-card/services/credit-card.service';
import { Share } from '@features/share/models/share';
import { Subscription } from '@features/subscription/models/subscription';
import { SubscriptionPage } from '@features/subscription/pages/subscription-page/subscription-page';
import { TagService } from '@features/tag/services/tag.service';
import { formatBrl } from '@shared/utils/currency';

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
          provide: ShareService,
          useValue: { loaded$: of(undefined), shares$: of([]), error$: of(null), loadAll: vi.fn() },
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

describe("DashboardPage — owner's part of subscriptions and shared expenses", () => {
  let httpMock: HttpTestingController;
  let selectedWallet$: BehaviorSubject<Wallet | null>;
  let expenses$: BehaviorSubject<readonly object[]>;
  let subscriptions$: BehaviorSubject<readonly Subscription[]>;

  const MONTH = '2026-12';

  function subscription(id: string, amount: number, extra: Partial<Subscription> = {}) {
    return {
      id,
      description: id,
      currency: 'BRL',
      state: 'PRODUCTION',
      flag: 'NONE',
      startMonth: '2026-01',
      endMonth: null,
      versions: [{ effectiveMonth: '2026-01', amount }],
      creditCardId: null,
      tagIds: [],
      ...extra,
    } as Subscription;
  }

  function expense(id: string, cost: number, walletId = PRESENT.id, installmentId?: string) {
    return { id, cost, remaining: cost, walletId, purchaseDate: '2026-12-01', installmentId };
  }

  function share(
    sourceType: Share['sourceType'],
    sourceId: string,
    ownerRatio: number,
    extra: Partial<Share> = {},
  ): Share {
    return {
      id: `share-${sourceId}`,
      sourceType,
      sourceId,
      ownerRatio,
      status: 'ACTIVE',
      stoppedFromMonth: null,
      quotas: [],
      ...extra,
    } as unknown as Share;
  }

  beforeEach(() => {
    selectedWallet$ = new BehaviorSubject<Wallet | null>(PRESENT);
    expenses$ = new BehaviorSubject<readonly object[]>([]);
    subscriptions$ = new BehaviorSubject<readonly Subscription[]>([]);

    TestBed.configureTestingModule({
      imports: [DashboardPage, SubscriptionPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: WalletService,
          useValue: {
            selectedWallet$,
            wallets$: new BehaviorSubject([PRESENT, FUTURE]),
            findPayersByWalletId: () => of([]),
          },
        },
        {
          provide: BulletService,
          useValue: { bullets$: new BehaviorSubject([]), loadByWalletId: vi.fn() },
        },
        {
          provide: ExpenseService,
          useValue: {
            expenses$,
            allExpenses$: new BehaviorSubject([]),
            loading$: new BehaviorSubject(false),
            loadMine: vi.fn(),
            loadByWalletId: vi.fn(),
          },
        },
        {
          provide: InstallmentService,
          useValue: { allInstallments$: new BehaviorSubject([]), loadByWalletId: vi.fn() },
        },
        {
          provide: SubscriptionService,
          useValue: {
            subscriptions$,
            loading$: new BehaviorSubject(false),
            saving$: new BehaviorSubject(false),
            updating$: new BehaviorSubject(null),
            deleting$: new BehaviorSubject(null),
            error$: new BehaviorSubject(null),
            loadSubscriptions: vi.fn(),
          },
        },
        { provide: CreditCardService, useValue: { cards$: of([]), loadAll: vi.fn() } },
        { provide: TagService, useValue: { tags$: of([]), loadAll: vi.fn() } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
  });

  function createDashboard() {
    const fixture = TestBed.createComponent(DashboardPage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const cards = () =>
      Array.from(element.querySelectorAll('.dashboard-subs-summary-val'), (node) =>
        node.textContent!.replace(/\s+/g, ' ').trim(),
      );
    return {
      fixture,
      cards,
      warning: () => element.querySelector('.ew-alert'),
      figures: () => ({
        spent: fixture.componentInstance['subsCurrentWalletSpent'](),
        subs: fixture.componentInstance['subsCurrentMonthAmount'](),
        pct: fixture.componentInstance['subsSharePct'](),
      }),
      answer(shares: readonly Share[]) {
        httpMock.expectOne('/api/shares').flush(shares);
        fixture.detectChanges();
      },
    };
  }

  const money = (value: number) => formatBrl(value).replace(/\s+/g, ' ');

  it('counts a split expense by the owner ratio and leaves the others whole', () => {
    expenses$.next([expense('dinner', 200), expense('book', 50)]);
    const page = createDashboard();

    page.answer([share('EXPENSE', 'dinner', 0.25)]);

    expect(page.figures().spent).toBe(100);
    expect(page.cards()[0]).toBe(money(100));
  });

  it('counts nothing for an expense passed on entirely (ratio 0)', () => {
    expenses$.next([expense('gift', 80)]);
    const page = createDashboard();

    page.answer([share('EXPENSE', 'gift', 0)]);

    expect(page.figures().spent).toBe(0);
  });

  it('does not discount the expense of a split installment a second time', () => {
    // The API already reduced its cost, and its share is INSTALLMENT on the plan.
    expenses$.next([expense('tv-parcel', 50, PRESENT.id, 'tv')]);
    const page = createDashboard();

    page.answer([share('INSTALLMENT', 'tv', 0.5), share('INSTALLMENT', 'tv-parcel', 0.5)]);

    expect(page.figures().spent).toBe(50);
  });

  it('counts a split subscription by the owner ratio, over the wallet budget', () => {
    subscriptions$.next([subscription('netflix', 60), subscription('gym', 100)]);
    const page = createDashboard();

    page.answer([share('SUBSCRIPTION', 'netflix', 0.5)]);

    expect(page.figures()).toMatchObject({ subs: 130, pct: '13.0' });
    expect(page.cards()[1]).toBe(`${money(130)} · 13.0%`);
  });

  it.each([
    { name: 'stopped before the month', extra: { stoppedFromMonth: MONTH }, expected: 60 },
    { name: 'stopping after the month', extra: { stoppedFromMonth: '2027-01' }, expected: 30 },
    { name: 'reverted', extra: { status: 'REVERTED' as const }, expected: 60 },
  ])('subscription share $name', ({ extra, expected }) => {
    subscriptions$.next([subscription('netflix', 60)]);
    const page = createDashboard();

    page.answer([share('SUBSCRIPTION', 'netflix', 0.5, extra)]);

    expect(page.figures().subs).toBe(expected);
  });

  it('ignores a reverted expense share', () => {
    expenses$.next([expense('dinner', 200)]);
    const page = createDashboard();

    page.answer([share('EXPENSE', 'dinner', 0.5, { status: 'REVERTED' })]);

    expect(page.figures().spent).toBe(200);
  });

  it('applies the ratio to the price in effect in the wallet month, on wallet switch too', () => {
    subscriptions$.next([
      subscription('netflix', 60, {
        versions: [
          { effectiveMonth: '2026-01', amount: 60 },
          { effectiveMonth: '2027-01', amount: 90 },
        ],
      }),
    ]);
    expenses$.next([expense('dinner', 200), expense('trip', 400, FUTURE.id)]);
    const page = createDashboard();
    page.answer([
      share('SUBSCRIPTION', 'netflix', 0.5),
      share('EXPENSE', 'trip', 0.25),
    ]);
    expect(page.figures()).toMatchObject({ subs: 30, spent: 200 });

    selectedWallet$.next(FUTURE);
    page.fixture.detectChanges();

    expect(page.figures()).toMatchObject({ subs: 45, spent: 100 });
  });

  it('shows dashes, not full values, while the shares load', () => {
    subscriptions$.next([subscription('netflix', 60)]);
    expenses$.next([expense('dinner', 200)]);
    const page = createDashboard();

    expect(page.cards()).toEqual(['—', '— · —%']);
    expect(page.warning()).toBeNull();
    page.answer([]);
  });

  it('shows dashes and a warning when the shares fail to load', () => {
    subscriptions$.next([subscription('netflix', 60)]);
    expenses$.next([expense('dinner', 200)]);
    const page = createDashboard();

    httpMock.expectOne('/api/shares').flush('boom', { status: 500, statusText: 'Error' });
    page.fixture.detectChanges();

    expect(page.cards()).toEqual(['—', '— · —%']);
    expect(page.warning()?.textContent).toContain('Could not load your shares');
  });

  it('matches the subscription page totals for the same data', () => {
    // Half cents (0.05 and 0.15 at 50%) expose a different rounding or summing order.
    subscriptions$.next([
      subscription('a', 0.05),
      subscription('b', 0.15),
      subscription('c', 33.33),
      subscription('d', 19.99, { state: 'PREVIEW' }),
      subscription('e', 80),
      subscription('gone', 500, { endMonth: '2026-06' }),
    ]);
    const shares = [
      share('SUBSCRIPTION', 'a', 0.5),
      share('SUBSCRIPTION', 'b', 0.5),
      share('SUBSCRIPTION', 'c', 0.33333333),
      share('SUBSCRIPTION', 'd', 0.5),
      share('SUBSCRIPTION', 'e', 0.25, { stoppedFromMonth: '2027-03' }),
    ];
    const dashboard = createDashboard();
    dashboard.answer(shares);

    const subscriptionPage = TestBed.createComponent(SubscriptionPage);
    subscriptionPage.detectChanges();
    for (const request of httpMock.match('/api/shares')) request.flush(shares);
    subscriptionPage.detectChanges();
    const cells = (subscriptionPage.nativeElement as HTMLElement).querySelectorAll('.ew-hero > div');
    const own = (index: number) =>
      cells[index]!.querySelector('.ew-hero-val')!.textContent!.replace(/[^\d,]/g, '').replace(',', '.');
    const [production, preview] = [own(1), own(2)];

    const pageCents = Math.round(Number(production) * 100) + Math.round(Number(preview) * 100);
    expect(Math.round(dashboard.figures().subs! * 100)).toBe(pageCents);
    expect(pageCents).toBeGreaterThan(0);
  });
});
