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

  it("shows the owner's part on card and header, keeping the list's amounts", () => {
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
    expect(amounts).toEqual(['R$ 60,00', 'R$ 100,00', 'R$ 40,00']);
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
