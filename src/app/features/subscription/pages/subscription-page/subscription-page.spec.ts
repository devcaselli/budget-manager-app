import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatDialog } from '@angular/material/dialog';
import { BehaviorSubject, Observable, of } from 'rxjs';

import { SubscriptionService } from '@features/subscription/services/subscription.service';
import { CreditCardService } from '@features/credit-card/services/credit-card.service';
import { WalletService } from '@features/wallet/services/wallet.service';
import { TagService } from '@features/tag/services/tag.service';
import { Subscription } from '@features/subscription/models/subscription';
import { Tag } from '@features/tag/models/tag';
import { Wallet } from '@features/wallet/models/wallet';
import { Share } from '@features/share/models/share';
import { ShareService } from '@features/share/services/share.service';
import { OmegaViewerLauncher } from '@shared/components/omega-viewer/omega-viewer-launcher';
import { OmegaViewerResult } from '@shared/components/omega-viewer/models/omega-viewer-result';
import { ToastService } from '@shared/services/toast.service';
import { formatBrl } from '@shared/utils/currency';

import { SubscriptionPage } from './subscription-page';

// ── Fakes ──────────────────────────────────────────────────────────────────
// Only the search-by-name-or-tag filtering (Tags Fase 2, Task 3), composed with the
// pre-existing state filter, is under test here.

class FakeSubscriptionService {
  readonly subscriptions$ = new BehaviorSubject<readonly Subscription[]>([]);
  readonly loading$ = new BehaviorSubject(false);
  readonly saving$ = new BehaviorSubject(false);
  readonly updating$ = new BehaviorSubject<string | null>(null);
  readonly deleting$ = new BehaviorSubject<string | null>(null);
  readonly error$ = new BehaviorSubject<string | null>(null);
  loadSubscriptions = vi.fn();
}

class FakeCreditCardService {
  readonly cards$ = new BehaviorSubject<readonly unknown[]>([]);
  loadAll = vi.fn();
}

class FakeTagService {
  readonly tags$ = new BehaviorSubject<readonly Tag[]>([]);
  loadAll = vi.fn();
}

class FakeWalletService {
  readonly selectedWallet$ = new BehaviorSubject<Wallet | null>(null);
  findPayersByWalletId(): Observable<unknown[]> {
    return of([]);
  }
}

class FakeOmegaViewerLauncher {
  readonly result$ = new BehaviorSubject<OmegaViewerResult>({ mutated: false });
  open = vi.fn().mockReturnValue(this.result$.asObservable());
}

function buildSubscription(overrides: Partial<Subscription> = {}): Subscription {
  return {
    id: 'sub-1',
    description: 'Netflix',
    currency: 'BRL',
    state: 'PRODUCTION',
    flag: 'NONE',
    startMonth: '2026-01',
    endMonth: null,
    versions: [{ effectiveMonth: '2026-01', amount: 30 }],
    creditCardId: null,
    tagIds: [],
    ...overrides,
  };
}

describe('SubscriptionPage — search by name or tag', () => {
  let fixture: ComponentFixture<SubscriptionPage>;
  let component: SubscriptionPage;
  let subscriptionService: FakeSubscriptionService;
  let tagService: FakeTagService;

  beforeEach(() => {
    vi.useFakeTimers();
    subscriptionService = new FakeSubscriptionService();
    tagService = new FakeTagService();

    TestBed.configureTestingModule({
      imports: [SubscriptionPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SubscriptionService, useValue: subscriptionService },
        { provide: CreditCardService, useClass: FakeCreditCardService },
        { provide: TagService, useValue: tagService },
        { provide: WalletService, useClass: FakeWalletService },
        { provide: MatDialog, useValue: { open: vi.fn() } },
      ],
    });

    fixture = TestBed.createComponent(SubscriptionPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function filteredItems() {
    return (
      component as unknown as {
        filteredSubscriptionItems: () => readonly { id: string; description: string }[];
      }
    ).filteredSubscriptionItems();
  }

  /** Sets the search control and flushes its 150ms debounce. */
  async function setSearch(value: string): Promise<void> {
    (component as unknown as { searchControl: { setValue: (v: string) => void } }).searchControl.setValue(value);
    await vi.advanceTimersByTimeAsync(150);
    fixture.detectChanges();
  }

  it('shows all items when the search term is empty', () => {
    subscriptionService.subscriptions$.next([
      buildSubscription({ id: 'a', description: 'Netflix' }),
      buildSubscription({ id: 'b', description: 'Spotify' }),
    ]);
    fixture.detectChanges();

    expect(filteredItems()).toHaveLength(2);
  });

  it('filters by case-insensitive name match', async () => {
    subscriptionService.subscriptions$.next([
      buildSubscription({ id: 'a', description: 'Netflix' }),
      buildSubscription({ id: 'b', description: 'Spotify' }),
    ]);
    fixture.detectChanges();

    await setSearch('net');

    expect(filteredItems().map((i) => i.id)).toEqual(['a']);
  });

  it('filters by assigned tag name, not just item name', async () => {
    tagService.tags$.next([{ id: 'tag-1', name: 'Streaming', parentId: null }]);
    subscriptionService.subscriptions$.next([
      buildSubscription({ id: 'a', description: 'Netflix', tagIds: ['tag-1'] }),
      buildSubscription({ id: 'b', description: 'Spotify', tagIds: [] }),
    ]);
    fixture.detectChanges();

    await setSearch('streaming');

    expect(filteredItems().map((i) => i.id)).toEqual(['a']);
  });

  it('composes search with the existing state filter (AND)', async () => {
    subscriptionService.subscriptions$.next([
      buildSubscription({ id: 'a', description: 'Netflix', state: 'PRODUCTION' }),
      buildSubscription({ id: 'b', description: 'Netflix Kids', state: 'PREVIEW' }),
    ]);
    fixture.detectChanges();

    (component as unknown as { setSubscriptionFilter: (f: string) => void }).setSubscriptionFilter(
      'production',
    );
    await setSearch('netflix');

    expect(filteredItems().map((i) => i.id)).toEqual(['a']);
  });

  it('returns no items when nothing matches name or tag', async () => {
    subscriptionService.subscriptions$.next([buildSubscription({ id: 'a', description: 'Netflix' })]);
    fixture.detectChanges();

    await setSearch('nonexistent');

    expect(filteredItems()).toHaveLength(0);
  });

  it('actually narrows the rendered rows, not just the computed', async () => {
    subscriptionService.subscriptions$.next([
      buildSubscription({ id: 'a', description: 'Netflix' }),
      buildSubscription({ id: 'b', description: 'Spotify' }),
    ]);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.ew-sub').length).toBe(2);

    await setSearch('net');

    const rows = fixture.nativeElement.querySelectorAll('.ew-sub');
    expect(rows.length).toBe(1);
    expect(rows[0].textContent).toContain('Netflix');
  });
});

describe('SubscriptionPage — openViewer — Omega Viewer launcher integration (F-16)', () => {
  let fixture: ComponentFixture<SubscriptionPage>;
  let component: SubscriptionPage;
  let subscriptionService: FakeSubscriptionService;
  let omegaViewerLauncher: FakeOmegaViewerLauncher;

  beforeEach(() => {
    subscriptionService = new FakeSubscriptionService();
    omegaViewerLauncher = new FakeOmegaViewerLauncher();

    TestBed.configureTestingModule({
      imports: [SubscriptionPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SubscriptionService, useValue: subscriptionService },
        { provide: CreditCardService, useClass: FakeCreditCardService },
        { provide: TagService, useClass: FakeTagService },
        { provide: WalletService, useClass: FakeWalletService },
        { provide: MatDialog, useValue: { open: vi.fn() } },
        { provide: OmegaViewerLauncher, useValue: omegaViewerLauncher },
      ],
    });

    const walletService = TestBed.inject(WalletService) as unknown as FakeWalletService;
    walletService.selectedWallet$.next({ id: 'wallet-1', effectiveMonth: '2026-11' } as Wallet);

    fixture = TestBed.createComponent(SubscriptionPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  function subscriptionItems() {
    return (
      component as unknown as {
        subscriptionItems: () => readonly { id: string; description: string }[];
      }
    ).subscriptionItems();
  }

  it('opens the launcher with the SUBSCRIPTION ref and does NOT reload the list when the result is unmutated', () => {
    subscriptionService.subscriptions$.next([buildSubscription({ id: 'sub-1' })]);
    fixture.detectChanges();
    subscriptionService.loadSubscriptions.mockClear();

    const [item] = subscriptionItems();
    (component as unknown as { openViewer: (s: unknown) => void }).openViewer(item);

    expect(omegaViewerLauncher.open).toHaveBeenCalledWith({ kind: 'SUBSCRIPTION', id: 'sub-1' }, '2026-11');

    omegaViewerLauncher.result$.next({ mutated: false });

    expect(subscriptionService.loadSubscriptions).not.toHaveBeenCalled();
  });

  it('reloads subscriptions when the launcher result reports mutated:true', () => {
    subscriptionService.subscriptions$.next([buildSubscription({ id: 'sub-1' })]);
    fixture.detectChanges();
    subscriptionService.loadSubscriptions.mockClear();

    const [item] = subscriptionItems();
    (component as unknown as { openViewer: (s: unknown) => void }).openViewer(item);

    omegaViewerLauncher.result$.next({ mutated: true });

    expect(subscriptionService.loadSubscriptions).toHaveBeenCalled();
  });

  it('opens the viewer from the info-cell keyboard trigger (Enter) — role=button, tabindex=0', () => {
    subscriptionService.subscriptions$.next([buildSubscription({ id: 'sub-1', description: 'Netflix' })]);
    fixture.detectChanges();

    const infoCell = fixture.nativeElement.querySelector('div[role="button"]');
    expect(infoCell).toBeTruthy();
    expect(infoCell.getAttribute('tabindex')).toBe('0');

    infoCell.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(omegaViewerLauncher.open).toHaveBeenCalledWith({ kind: 'SUBSCRIPTION', id: 'sub-1' }, '2026-11');
  });

  it('opens the viewer from the info-cell keyboard trigger (Space)', () => {
    subscriptionService.subscriptions$.next([buildSubscription({ id: 'sub-1', description: 'Netflix' })]);
    fixture.detectChanges();

    const infoCell = fixture.nativeElement.querySelector('div[role="button"]');
    infoCell.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));

    expect(omegaViewerLauncher.open).toHaveBeenCalledWith({ kind: 'SUBSCRIPTION', id: 'sub-1' }, '2026-11');
  });

  it('opens the viewer from the visibility icon button in the row actions cluster', () => {
    subscriptionService.subscriptions$.next([buildSubscription({ id: 'sub-1', description: 'Netflix' })]);
    fixture.detectChanges();

    const viewButton = fixture.nativeElement.querySelector('button[title="View subscription"]');
    expect(viewButton).toBeTruthy();

    viewButton.click();

    expect(omegaViewerLauncher.open).toHaveBeenCalledWith({ kind: 'SUBSCRIPTION', id: 'sub-1' }, '2026-11');
  });
});

describe('SubscriptionPage — owner and full totals', () => {
  let fixture: ComponentFixture<SubscriptionPage>;
  let subscriptionService: FakeSubscriptionService;
  let walletService: FakeWalletService;
  let httpMock: HttpTestingController;

  const WALLET_MONTH = '2026-12';

  function wallet(effectiveMonth = WALLET_MONTH): Wallet {
    return { id: `wallet-${effectiveMonth}`, effectiveMonth } as Wallet;
  }

  function share(sourceId: string, ownerRatio: number, overrides: Partial<Share> = {}): Share {
    return {
      id: `share-${sourceId}`,
      walletId: 'wallet-origin',
      sourceType: 'SUBSCRIPTION',
      sourceId,
      sourceName: sourceId,
      // Frozen at creation time: must not be used.
      totalAmount: 1998,
      ownerShare: 999,
      ownerRatio,
      currency: 'BRL',
      status: 'ACTIVE',
      quotas: [],
      paymentIds: [],
      createdAt: '2026-01-01T00:00:00Z',
      revertedAt: null,
      stoppedFromMonth: null,
      ...overrides,
    };
  }

  function subscription(id: string, amount: number, overrides: Partial<Subscription> = {}) {
    return buildSubscription({
      id,
      versions: [{ effectiveMonth: '2026-01', amount }],
      ...overrides,
    });
  }

  /**
   * Answers every pending request as the API would. The wallet endpoint only returns shares of
   * subscriptions charged in that wallet, which none of the split cases below are.
   */
  function answerApi(ownerShares: readonly Share[] = []): void {
    for (const request of httpMock.match(() => true)) {
      request.flush(request.request.url === '/api/shares' ? ownerShares : []);
    }
    fixture.detectChanges();
  }

  function failShares(): void {
    httpMock.expectOne('/api/shares').flush('boom', { status: 500, statusText: 'Error' });
    fixture.detectChanges();
  }

  function select(next: Wallet | null): void {
    walletService.selectedWallet$.next(next);
    fixture.detectChanges();
  }

  function createPage(): void {
    fixture = TestBed.createComponent(SubscriptionPage);
    fixture.detectChanges();
  }

  /** `[own, full]` as rendered in the production and preview hero cards. */
  function card(index: 1 | 2): readonly string[] {
    const cell = fixture.nativeElement.querySelectorAll('.ew-hero > div')[index] as HTMLElement;
    return ['.ew-hero-val', '.ew-hero-delta'].map((selector) =>
      cell.querySelector(selector)!.textContent!.replace(/\s+/g, ' ').trim(),
    );
  }

  const production = () => card(1);
  const preview = () => card(2);
  const headerValue = () => fixture.nativeElement.querySelector('.ew-head-meta span') as HTMLElement;
  const warning = () => fixture.nativeElement.querySelector('.ew-alert') as HTMLElement | null;

  function brl(value: number): string {
    return formatBrl(value).replace(/\s+/g, ' ');
  }

  function totals(own: number | '—', full: number): readonly string[] {
    return [own === '—' ? own : brl(own), `full · ${brl(full)}`];
  }

  beforeEach(() => {
    subscriptionService = new FakeSubscriptionService();
    subscriptionService.subscriptions$.next([
      subscription('netflix', 60),
      subscription('gym', 100),
      subscription('trial', 40, { state: 'PREVIEW' }),
    ]);

    TestBed.configureTestingModule({
      imports: [SubscriptionPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SubscriptionService, useValue: subscriptionService },
        { provide: CreditCardService, useClass: FakeCreditCardService },
        { provide: TagService, useClass: FakeTagService },
        { provide: WalletService, useClass: FakeWalletService },
        { provide: MatDialog, useValue: { open: vi.fn() } },
      ],
    });

    walletService = TestBed.inject(WalletService) as unknown as FakeWalletService;
    httpMock = TestBed.inject(HttpTestingController);
  });

  it('applies the split of a preview subscription under a common wallet', () => {
    createPage();
    select(wallet());
    answerApi([share('trial', 0.5)]);

    expect(preview()).toEqual(totals(20, 40));
  });

  it('applies the split of a subscription that starts after the wallet month', () => {
    subscriptionService.subscriptions$.next([
      subscription('netflix', 60, {
        startMonth: '2026-12',
        versions: [{ effectiveMonth: '2026-12', amount: 60 }],
      }),
    ]);
    createPage();
    select(wallet('2026-11'));
    answerApi([share('netflix', 0.5)]);

    expect(production()).toEqual(totals(30, 60));
  });

  it('ignores a reverted share and shares of other source types', () => {
    createPage();
    select(wallet());
    answerApi([
      share('netflix', 0.5, { status: 'REVERTED' }),
      share('gym', 0.5, { sourceType: 'EXPENSE' }),
    ]);

    expect(production()).toEqual(totals(160, 160));
  });

  it.each([
    { stoppedFromMonth: '2026-11', own: 160 },
    { stoppedFromMonth: '2026-12', own: 160 },
    { stoppedFromMonth: '2027-01', own: 130 },
  ])('honours a share stopped from $stoppedFromMonth', ({ stoppedFromMonth, own }) => {
    createPage();
    select(wallet());
    answerApi([share('netflix', 0.5, { stoppedFromMonth })]);

    expect(production()).toEqual(totals(own, 160));
  });

  it("shows the owner's part on card, header and rows", () => {
    createPage();
    select(wallet());
    answerApi([share('netflix', 0.5), share('trial', 0.25)]);

    expect(production()).toEqual(totals(130, 160));
    expect(preview()).toEqual(totals(10, 40));
    expect(headerValue().textContent!.replace(/\s+/g, ' ')).toBe(brl(130));
    expect(headerValue().classList).toContain('ew-blur');
    const amounts = [...fixture.nativeElement.querySelectorAll('.ew-sub-amount b')].map((el) =>
      (el as HTMLElement).textContent!.replace(/\s+/g, ' '),
    );
    expect(amounts).toEqual(['R$ 30,00', 'R$ 100,00', 'R$ 10,00']);
  });

  it('counts nothing for a subscription the owner does not pay', () => {
    createPage();
    select(wallet());
    answerApi([share('netflix', 0)]);

    expect(production()).toEqual(totals(100, 160));
  });

  it('applies the ratio to the price in effect, not the one at split time', () => {
    subscriptionService.subscriptions$.next([
      subscription('netflix', 60, {
        versions: [
          { effectiveMonth: '2026-01', amount: 60 },
          { effectiveMonth: '2026-11', amount: 90 },
        ],
      }),
    ]);
    createPage();
    select(wallet());
    answerApi([share('netflix', 0.5)]);

    expect(production()).toEqual(totals(45, 90));
  });

  it('never shows the full value as own while wallet or shares are missing (F5)', () => {
    createPage();
    expect(production()).toEqual(totals('—', 160));

    answerApi([share('netflix', 0.5)]);
    expect(production()).toEqual(totals('—', 160));

    select(wallet());
    expect(production()).toEqual(totals(130, 160));

    select(null);
    expect(production()).toEqual(totals('—', 160));
  });

  it('waits for the shares when the wallet is already selected', () => {
    walletService.selectedWallet$.next(wallet());
    createPage();

    expect(production()).toEqual(totals('—', 160));
    expect(warning()).toBeNull();
  });

  it('recomputes on wallet switch without a new request', () => {
    createPage();
    select(wallet());
    answerApi([share('netflix', 0.5, { stoppedFromMonth: '2027-01' })]);

    select(wallet('2027-02'));

    expect(production()).toEqual(totals(160, 160));
    httpMock.expectNone(() => true);
  });

  it('keeps the owner total hidden and warns when the load fails', () => {
    createPage();
    select(wallet());
    failShares();

    expect(production()).toEqual(totals('—', 160));
    expect(warning()?.textContent).toContain('Could not load your shares');
  });

  it('ignores what an earlier visit left in the service until the reload answers', () => {
    createPage();
    select(wallet());
    answerApi([share('netflix', 0.5)]);
    fixture.destroy();

    createPage();
    expect(production()).toEqual(totals('—', 160));

    answerApi([share('netflix', 0)]);
    expect(production()).toEqual(totals(100, 160));
  });

  it('recovers when an earlier load fails before the one of this page succeeds', () => {
    TestBed.inject(ShareService).loadAll();
    createPage();
    select(wallet());
    const [earlier, own] = httpMock.match('/api/shares');

    earlier.flush('boom', { status: 500, statusText: 'Error' });
    own.flush([share('netflix', 0.5)]);
    fixture.detectChanges();

    expect(production()).toEqual(totals(130, 160));
    expect(warning()).toBeNull();
  });
});

describe('SubscriptionPage — split button', () => {
  let fixture: ComponentFixture<SubscriptionPage>;
  let subscriptionService: FakeSubscriptionService;
  let walletService: FakeWalletService;
  let httpMock: HttpTestingController;
  let createdShare: Share | null;
  const open = vi.fn((_component: unknown, _config: { data: unknown }) => ({
    componentInstance: { createdShare: () => createdShare },
    afterClosed: () => of(createdShare ?? undefined),
  }));
  const toast = { show: vi.fn() };
  const wallet = { id: 'wallet-1', effectiveMonth: '2026-12' } as Wallet;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-15T12:00:00-03:00'));
    createdShare = null;
    open.mockClear();
    toast.show.mockClear();
    subscriptionService = new FakeSubscriptionService();

    TestBed.configureTestingModule({
      imports: [SubscriptionPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SubscriptionService, useValue: subscriptionService },
        { provide: CreditCardService, useClass: FakeCreditCardService },
        { provide: TagService, useClass: FakeTagService },
        { provide: WalletService, useClass: FakeWalletService },
        { provide: MatDialog, useValue: { open } },
        { provide: ToastService, useValue: toast },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    walletService = TestBed.inject(WalletService) as unknown as FakeWalletService;
    walletService.selectedWallet$.next(wallet);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  function create(overrides: Partial<Subscription> = {}): void {
    subscriptionService.subscriptions$.next([buildSubscription(overrides)]);
    fixture = TestBed.createComponent(SubscriptionPage);
    fixture.detectChanges();
  }

  function answer(shares: readonly Partial<Share>[]): void {
    httpMock.expectOne('/api/shares').flush(shares);
    fixture.detectChanges();
  }

  function failShares(): void {
    httpMock.expectOne('/api/shares').flush('boom', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
  }

  function splitButton(): HTMLButtonElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector('[aria-label="Split Netflix"]');
  }

  function openedSource(): unknown {
    splitButton()!.click();
    return (open.mock.calls.at(-1)![1].data as { source: unknown }).source;
  }

  const share = (overrides: Partial<Share> = {}): Partial<Share> => ({
    id: 'share-1',
    sourceType: 'SUBSCRIPTION',
    sourceId: 'sub-1',
    status: 'ACTIVE',
    ownerRatio: 0.5,
    stoppedFromMonth: null,
    ...overrides,
  });

  it('is hidden while shares load and shown once they arrive', () => {
    create();
    expect(splitButton()).toBeNull();

    answer([]);

    expect(splitButton()?.textContent?.trim()).toBe('Split');
  });

  it.each([
    { name: 'active share', overrides: {}, visible: false },
    { name: 'stopped share', overrides: { stoppedFromMonth: '2026-01' }, visible: false },
    { name: 'reverted share', overrides: { status: 'REVERTED' as const }, visible: true },
  ])('$name: visible $visible', (c) => {
    create();
    answer([share(c.overrides)]);

    expect(splitButton() !== null).toBe(c.visible);
  });

  it('stays hidden when the shares fail to load', () => {
    create();
    failShares();

    expect(splitButton()).toBeNull();
  });

  it('is hidden without a wallet', () => {
    create();
    answer([]);
    walletService.selectedWallet$.next(null);
    fixture.detectChanges();

    expect(splitButton()).toBeNull();
  });

  it('is hidden for a subscription that has not started today, which the API refuses', () => {
    walletService.selectedWallet$.next({ ...wallet, effectiveMonth: '2027-01' });
    create({ startMonth: '2027-01', versions: [{ effectiveMonth: '2027-01', amount: 30 }] });
    answer([]);

    expect(splitButton()).toBeNull();
  });

  it.each([
    { name: 'ended in the past', endMonth: '2026-06', visible: false },
    { name: 'ending this month', endMonth: '2026-12', visible: false },
    { name: 'ending in a future month', endMonth: '2027-03', visible: true },
  ])('R4-03: $name: visible $visible', (c) => {
    create({ endMonth: c.endMonth });
    fixture.componentInstance['activeOnly'].set(false);
    fixture.detectChanges();
    answer([]);

    expect(fixture.nativeElement.querySelectorAll('.ew-sub')).toHaveLength(1);
    expect(splitButton() !== null).toBe(c.visible);
  });

  it('sends the wallet month price as visible and today price as registered', () => {
    walletService.selectedWallet$.next({ ...wallet, effectiveMonth: '2027-01' });
    create({
      versions: [
        { effectiveMonth: '2026-01', amount: 30 },
        { effectiveMonth: '2027-01', amount: 45 },
      ],
    });
    answer([]);

    expect(openedSource()).toEqual({
      sourceType: 'SUBSCRIPTION',
      id: 'sub-1',
      name: 'Netflix',
      currency: 'BRL',
      visibleAmount: 45,
      registeredAmount: 30,
    });
  });

  it('takes the registered price from the local month at 22h in UTC-3', () => {
    vi.stubEnv('TZ', 'America/Sao_Paulo');
    vi.setSystemTime(new Date('2026-12-31T22:00:00-03:00'));
    expect(new Date().toISOString().slice(0, 7)).toBe('2027-01');
    create({
      versions: [
        { effectiveMonth: '2026-01', amount: 30 },
        { effectiveMonth: '2027-01', amount: 45 },
      ],
    });
    answer([]);

    expect(openedSource()).toMatchObject({ registeredAmount: 30 });
  });

  it('reloads shares after creating and toasts', () => {
    create();
    answer([]);
    createdShare = share() as Share;
    const payers = vi.spyOn(walletService, 'findPayersByWalletId');

    splitButton()!.click();
    fixture.detectChanges();

    expect(toast.show).toHaveBeenCalledWith('Split created');
    expect(payers).toHaveBeenCalledWith('wallet-1');
    answer([share()]);
    expect(splitButton()).toBeNull();
  });

  it('R3-06: a partial list left by create() after a failed load is not treated as full', () => {
    create({ versions: [{ effectiveMonth: '2026-01', amount: 30 }] });
    failShares();
    const shareService = TestBed.inject(ShareService);

    shareService
      .create({
        walletId: 'wallet-1',
        sourceType: 'SUBSCRIPTION',
        sourceId: 'other',
        totalAmount: 10,
        currency: 'BRL',
        ownerShare: 5,
        quotas: [],
      })
      .subscribe();
    httpMock.expectOne('/api/shares').flush(share({ id: 'share-2', sourceId: 'other' }));
    fixture.detectChanges();

    expect(splitButton()).toBeNull();
    expect(fixture.nativeElement.querySelector('.ew-head-meta span').textContent).toContain('—');
  });

  it('keeps totals and buttons unavailable when the reload after creating fails', () => {
    create();
    answer([]);
    createdShare = share() as Share;
    splitButton()!.click();
    failShares();

    expect(splitButton()).toBeNull();
    expect(fixture.nativeElement.querySelector('.ew-alert')).not.toBeNull();
  });
});

describe('SubscriptionPage — owner and full amount per row', () => {
  let fixture: ComponentFixture<SubscriptionPage>;
  let subscriptionService: FakeSubscriptionService;
  let walletService: FakeWalletService;
  let httpMock: HttpTestingController;
  let createdShare: Share | null;
  const open = vi.fn(() => ({
    componentInstance: { createdShare: () => createdShare },
    afterClosed: () => of(createdShare ?? undefined),
  }));
  const wallet = { id: 'wallet-1', effectiveMonth: '2026-12' } as Wallet;

  beforeEach(() => {
    createdShare = null;
    subscriptionService = new FakeSubscriptionService();
    TestBed.configureTestingModule({
      imports: [SubscriptionPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SubscriptionService, useValue: subscriptionService },
        { provide: CreditCardService, useClass: FakeCreditCardService },
        { provide: TagService, useClass: FakeTagService },
        { provide: WalletService, useClass: FakeWalletService },
        { provide: MatDialog, useValue: { open } },
        { provide: ToastService, useValue: { show: vi.fn() } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    walletService = TestBed.inject(WalletService) as unknown as FakeWalletService;
    walletService.selectedWallet$.next(wallet);
  });

  const netflix = (overrides: Partial<Subscription> = {}) =>
    buildSubscription({ versions: [{ effectiveMonth: '2026-01', amount: 60 }], ...overrides });

  function create(...subscriptions: Subscription[]): void {
    subscriptionService.subscriptions$.next(subscriptions.length ? subscriptions : [netflix()]);
    fixture = TestBed.createComponent(SubscriptionPage);
    fixture.componentInstance['activeOnly'].set(false);
    fixture.detectChanges();
  }

  function answer(shares: readonly Partial<Share>[]): void {
    httpMock.expectOne('/api/shares').flush(shares);
    fixture.detectChanges();
  }

  const share = (overrides: Partial<Share> = {}): Partial<Share> => ({
    id: 'share-1',
    sourceType: 'SUBSCRIPTION',
    sourceId: 'sub-1',
    status: 'ACTIVE',
    ownerRatio: 0.5,
    stoppedFromMonth: null,
    quotas: [
      { payerId: 'p1', payerName: 'Zuleica', ratio: 0.5, amount: 30, monthlyAmount: 30, paymentIds: [] },
    ],
    ...overrides,
  });

  const elements = () => fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(elements().querySelectorAll<HTMLElement>('.ew-sub'));
  const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
  const brl = (value: number) => formatBrl(value).replace(/\s+/g, ' ');

  /** `[big, ...small lines]` of a row, and whether it carries the SHARED pill. */
  function row(index = 0) {
    const amount = rows()[index]!.querySelector('.ew-sub-amount')!;
    return {
      lines: Array.from(amount.children, text),
      shared: Array.from(rows()[index]!.querySelectorAll('.ew-sub-pills .ew-pill'), text).includes('SHARED'),
    };
  }

  const split = (own: number, full: number) => ({
    lines: [brl(own), 'per month', `full · ${brl(full)}`],
    shared: true,
  });
  const whole = { lines: [brl(60), 'per month'], shared: false };
  const unknown = { lines: [brl(60), 'full · per month'], shared: false };

  it('shows the owner part big, the full price small and SHARED', () => {
    create();
    answer([share()]);

    expect(row()).toEqual(split(30, 60));
    const blurred = rows()[0]!.querySelectorAll('.ew-sub-amount .ew-blur');
    expect(blurred).toHaveLength(2);
  });

  it('leaves a row without a share as it was', () => {
    create();
    answer([]);

    expect(row()).toEqual(whole);
  });

  it.each([
    { ratio: 0, own: 0 },
    { ratio: 1, own: 60 },
  ])('marks a split with owner ratio $ratio', ({ ratio, own }) => {
    create();
    answer([share({ ownerRatio: ratio })]);

    expect(row()).toEqual(split(own, 60));
  });

  it.each([
    { name: 'stopped before the month', overrides: { stoppedFromMonth: '2026-12' } },
    { name: 'reverted', overrides: { status: 'REVERTED' as const } },
    { name: 'of another type', overrides: { sourceType: 'EXPENSE' as const } },
  ])('treats a share $name as not split', ({ overrides }) => {
    create();
    answer([share(overrides)]);

    expect(row()).toEqual(whole);
  });

  it('keeps a share that stops in a later month', () => {
    create();
    answer([share({ stoppedFromMonth: '2027-01' })]);

    expect(row()).toEqual(split(30, 60));
  });

  it('splits PREVIEW and inactive rows too', () => {
    create(netflix({ state: 'PREVIEW' }), netflix({ id: 'sub-2', endMonth: '2026-06' }));
    answer([share(), share({ id: 'share-2', sourceId: 'sub-2' })]);

    expect(row(0)).toEqual(split(30, 60));
    expect(row(1)).toEqual(split(30, 60));
  });

  it('applies the ratio to the price of the wallet month and labels the trend as full', () => {
    create(
      netflix({
        versions: [
          { effectiveMonth: '2026-01', amount: 40 },
          { effectiveMonth: '2026-12', amount: 60 },
        ],
      }),
    );
    answer([share()]);

    expect(row().lines).toEqual([
      brl(30),
      'current · per month',
      `full · ${brl(60)}`,
      `full · ${brl(40)} → ${brl(60)}`,
    ]);
  });

  it('labels the price as full while shares load', () => {
    create();

    expect(row()).toEqual(unknown);
    answer([]);
  });

  it('labels the price as full when the shares fail', () => {
    create();
    httpMock.expectOne('/api/shares').flush('boom', { status: 500, statusText: 'Error' });
    fixture.detectChanges();

    expect(row()).toEqual(unknown);
  });

  it('labels the price as full without a wallet', () => {
    create();
    answer([share()]);

    walletService.selectedWallet$.next(null);
    fixture.detectChanges();

    expect(row()).toEqual(unknown);
  });

  it('updates the row after a Split is created', () => {
    create();
    answer([]);
    createdShare = share() as Share;

    elements().querySelector<HTMLButtonElement>('[aria-label="Split Netflix"]')!.click();
    fixture.detectChanges();
    answer([share()]);

    expect(row()).toEqual(split(30, 60));
  });

  it('adds up, over the active production rows, to the header total', () => {
    const priced = (id: string, amount: number, overrides: Partial<Subscription> = {}) =>
      netflix({ id, versions: [{ effectiveMonth: '2026-01', amount }], ...overrides });
    create(
      priced('a', 0.05),
      priced('b', 0.15),
      priced('c', 33.33),
      priced('d', 80),
      priced('p', 19.99, { state: 'PREVIEW' }),
      priced('gone', 500, { endMonth: '2026-06' }),
    );
    answer([
      share({ sourceId: 'a' }),
      share({ sourceId: 'b' }),
      share({ sourceId: 'c', ownerRatio: 0.33333333 }),
      share({ sourceId: 'p' }),
    ]);

    const cents = (value: string) => Number(value.replace(/\D/g, ''));
    const sum = [0, 1, 2, 3].reduce((acc, index) => acc + cents(row(index).lines[0]!), 0);

    expect(sum).toBe(cents(text(elements().querySelector('.ew-head-meta span'))!));
    expect(sum).toBeGreaterThan(0);
  });

  it('never names the payer in the row, attributes included', () => {
    create();
    answer([share()]);

    expect(rows()[0]!.outerHTML).not.toContain('Zuleica');
  });
});
