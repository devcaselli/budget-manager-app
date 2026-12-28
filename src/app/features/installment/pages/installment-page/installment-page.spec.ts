import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { InteractiveShareDialogComponent } from '@features/share/components/interactive-share-dialog/interactive-share-dialog.component';
import { Share } from '@features/share/models/share';
import { ToastService } from '@shared/services/toast.service';
import { MatDialog } from '@angular/material/dialog';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';

import { InstallmentFilter, InstallmentService } from '@features/installment/services/installment.service';
import { WalletService } from '@features/wallet/services/wallet.service';
import { TagService } from '@features/tag/services/tag.service';
import { Installment, CreditCard } from '@features/installment/models/installment';
import { Tag } from '@features/tag/models/tag';
import { Wallet } from '@features/wallet/models/wallet';
import { OmegaViewerLauncher } from '@shared/components/omega-viewer/omega-viewer-launcher';
import { OmegaViewerResult } from '@shared/components/omega-viewer/models/omega-viewer-result';

import { InstallmentPage } from './installment-page';

// ── Fakes ──────────────────────────────────────────────────────────────────
// Only the search-by-name-or-tag filtering (Tags Fase 2, Task 3) is under test here —
// we stub every injected service so the component drives installments$/tags$ directly,
// with no HTTP wiring.

class FakeInstallmentService {
  readonly installments$ = new BehaviorSubject<readonly Installment[]>([]);
  readonly allInstallments$ = new BehaviorSubject<readonly Installment[]>([]);
  readonly pagination$ = new BehaviorSubject({ page: 0, size: 7, totalElements: 0, totalPages: 0 });
  readonly creditCards$ = new BehaviorSubject<readonly CreditCard[]>([]);
  readonly loading$ = new BehaviorSubject(false);
  readonly saving$ = new BehaviorSubject(false);
  readonly deleting$ = new BehaviorSubject<string | null>(null);
  readonly error$ = new BehaviorSubject<string | null>(null);
  readonly filter$ = new BehaviorSubject<InstallmentFilter>({
    creditCardId: null,
    sort: 'ENDING_SOON',
    page: 0,
    size: 7,
  });
  loadByWalletId = vi.fn();
  setFilter = vi.fn();
  exportByWalletId = vi.fn(() => of(new Blob(['csv'], { type: 'text/csv' })));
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

function buildInstallment(overrides: Partial<Installment> = {}): Installment {
  return {
    id: 'inst-1',
    description: 'Notebook',
    details: null,
    originalValue: 1000,
    installmentValue: 100,
    currency: 'BRL',
    installmentNumber: 10,
    purchaseDate: '2026-01-01',
    lastInstallmentDate: '2026-10',
    creditCardId: 'card-1',
    sourceWalletId: 'wallet-1',
    sourceEffectiveMonth: '2026-01',
    shared: false,
    ownerRatio: null,
    effectiveOriginalValue: 1000,
    effectiveInstallmentValue: 100,
    tagIds: [],
    ...overrides,
  };
}

describe('InstallmentPage — search by name or tag', () => {
  let fixture: ComponentFixture<InstallmentPage>;
  let component: InstallmentPage;
  let installmentService: FakeInstallmentService;
  let tagService: FakeTagService;

  beforeEach(() => {
    vi.useFakeTimers();
    installmentService = new FakeInstallmentService();
    tagService = new FakeTagService();

    TestBed.configureTestingModule({
      imports: [InstallmentPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: InstallmentService, useValue: installmentService },
        { provide: TagService, useValue: tagService },
        { provide: WalletService, useClass: FakeWalletService },
        { provide: MatDialog, useValue: { open: vi.fn() } },
      ],
    });

    fixture = TestBed.createComponent(InstallmentPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function filteredListItems() {
    return (
      component as unknown as {
        filteredListItems: () => readonly { id: string; description: string }[];
      }
    ).filteredListItems();
  }

  function searchControl() {
    return (component as unknown as { searchControl: { setValue: (v: string) => void } }).searchControl;
  }

  /** Sets the search control and flushes its 150ms debounce. */
  async function setSearch(value: string): Promise<void> {
    searchControl().setValue(value);
    await vi.advanceTimersByTimeAsync(150);
    fixture.detectChanges();
  }

  it('shows all items when the search term is empty', () => {
    installmentService.installments$.next([
      buildInstallment({ id: 'a', description: 'Notebook' }),
      buildInstallment({ id: 'b', description: 'Phone' }),
    ]);
    fixture.detectChanges();

    expect(filteredListItems()).toHaveLength(2);
  });

  it('filters by case-insensitive name match', async () => {
    const items = [
      buildInstallment({ id: 'a', description: 'Notebook' }),
      buildInstallment({ id: 'b', description: 'Phone' }),
    ];
    // Real InstallmentService loads installments$ (page) and allInstallments$ (full set)
    // together in one request (see its constructor's forkJoin) — populating both here
    // mirrors that, since an active search reads from allInstallments$ (see the "outside
    // the loaded page" regression test below for why).
    installmentService.installments$.next(items);
    installmentService.allInstallments$.next(items);
    fixture.detectChanges();

    await setSearch('note');

    expect(filteredListItems().map((i) => i.id)).toEqual(['a']);
  });

  it('filters by assigned tag name, not just item name', async () => {
    tagService.tags$.next([{ id: 'tag-1', name: 'Electronics', parentId: null }]);
    const items = [
      buildInstallment({ id: 'a', description: 'Notebook', tagIds: ['tag-1'] }),
      buildInstallment({ id: 'b', description: 'Phone', tagIds: [] }),
    ];
    installmentService.installments$.next(items);
    installmentService.allInstallments$.next(items);
    fixture.detectChanges();

    await setSearch('electronics');

    expect(filteredListItems().map((i) => i.id)).toEqual(['a']);
  });

  it('returns no items when nothing matches name or tag', async () => {
    const items = [buildInstallment({ id: 'a', description: 'Notebook' })];
    installmentService.installments$.next(items);
    installmentService.allInstallments$.next(items);
    fixture.detectChanges();

    await setSearch('nonexistent');

    expect(filteredListItems()).toHaveLength(0);
  });

  it('actually narrows the rendered rows, not just the computed', async () => {
    const items = [
      buildInstallment({ id: 'a', description: 'Notebook' }),
      buildInstallment({ id: 'b', description: 'Phone' }),
    ];
    installmentService.installments$.next(items);
    installmentService.allInstallments$.next(items);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.installment-alloc').length).toBe(2);

    await setSearch('note');

    const rows = fixture.nativeElement.querySelectorAll('.installment-alloc');
    expect(rows.length).toBe(1);
    expect(rows[0].textContent).toContain('Notebook');
  });

  it('debounces rapid typing into a single filter pass', async () => {
    const items = [
      buildInstallment({ id: 'a', description: 'Notebook' }),
      buildInstallment({ id: 'b', description: 'Phone' }),
    ];
    installmentService.installments$.next(items);
    installmentService.allInstallments$.next(items);
    fixture.detectChanges();

    const control = searchControl();
    control.setValue('n');
    control.setValue('no');
    control.setValue('not');
    await vi.advanceTimersByTimeAsync(50); // still within the 150ms debounce window
    fixture.detectChanges();
    expect(filteredListItems()).toHaveLength(2);

    await vi.advanceTimersByTimeAsync(150);
    fixture.detectChanges();
    expect(filteredListItems().map((i) => i.id)).toEqual(['a']);
  });

  // Regression: search used to filter only `installments$` (the current server-side
  // page, 7 items by default), so an installment sitting on any other page could never
  // match, no matter how exact the query — the bug this suite is guarding against.
  it('finds an installment that only exists in the full wallet set, outside the loaded page', async () => {
    // Current page (what installments$ holds) has no match at all.
    installmentService.installments$.next([
      buildInstallment({ id: 'a', description: 'Phone' }),
    ]);
    // allInstallments$ is the wallet's full, unpaginated set — the match lives only here.
    installmentService.allInstallments$.next([
      buildInstallment({ id: 'a', description: 'Phone' }),
      buildInstallment({ id: 'z', description: 'Notebook' }),
    ]);
    fixture.detectChanges();

    await setSearch('note');

    expect(filteredListItems().map((i) => i.id)).toEqual(['z']);
  });

  it('falls back to the current page when the search term is cleared', async () => {
    installmentService.installments$.next([
      buildInstallment({ id: 'a', description: 'Phone' }),
    ]);
    installmentService.allInstallments$.next([
      buildInstallment({ id: 'a', description: 'Phone' }),
      buildInstallment({ id: 'z', description: 'Notebook' }),
    ]);
    fixture.detectChanges();

    await setSearch('note');
    expect(filteredListItems().map((i) => i.id)).toEqual(['z']);

    await setSearch('');
    // Empty query: back to page-scoped results (unchanged pagination behavior) — only
    // 'a' (Phone) is on the loaded page, 'z' lives elsewhere in the wallet.
    expect(filteredListItems().map((i) => i.id)).toEqual(['a']);
  });
});

describe('InstallmentPage — export CSV', () => {
  let fixture: ComponentFixture<InstallmentPage>;
  let component: InstallmentPage;
  let installmentService: FakeInstallmentService;
  let walletService: FakeWalletService;

  const wallet: Wallet = {
    id: 'wallet-1',
    description: 'Main',
    budget: 1000,
    remaining: 500,
    startDate: '2026-01-01',
    closedDate: null,
    closed: false,
    effectiveMonth: '2026-01',
    state: 'PRODUCTION',
  };

  beforeEach(() => {
    installmentService = new FakeInstallmentService();
    walletService = new FakeWalletService();

    TestBed.configureTestingModule({
      imports: [InstallmentPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: InstallmentService, useValue: installmentService },
        { provide: TagService, useClass: FakeTagService },
        { provide: WalletService, useValue: walletService },
        { provide: MatDialog, useValue: { open: vi.fn() } },
      ],
    });

    fixture = TestBed.createComponent(InstallmentPage);
    component = fixture.componentInstance;
  });

  function exportButton(): HTMLButtonElement | null {
    return fixture.nativeElement.querySelector('.installment-filters button:last-child');
  }

  it('disables the Export CSV button when no wallet is selected', () => {
    fixture.detectChanges();

    expect(exportButton()?.disabled).toBe(true);
  });

  it('enables the Export CSV button once a wallet is selected', () => {
    walletService.selectedWallet$.next(wallet);
    fixture.detectChanges();

    expect(exportButton()?.disabled).toBe(false);
  });

  it('calls exportByWalletId with the selected wallet id and current filter on click', () => {
    walletService.selectedWallet$.next(wallet);
    installmentService.filter$.next({ creditCardId: 'cc-1', sort: 'ENDING_LATE', page: 0, size: 7 });
    fixture.detectChanges();

    (component as unknown as { onExportClick: () => void }).onExportClick();

    expect(installmentService.exportByWalletId).toHaveBeenCalledWith('wallet-1', {
      creditCardId: 'cc-1',
      sort: 'ENDING_LATE',
      page: 0,
      size: 7,
    });
  });

  it('does nothing when no wallet is selected', () => {
    fixture.detectChanges();

    (component as unknown as { onExportClick: () => void }).onExportClick();

    expect(installmentService.exportByWalletId).not.toHaveBeenCalled();
  });

  it('does not throw when the export request errors', () => {
    walletService.selectedWallet$.next(wallet);
    installmentService.exportByWalletId = vi.fn(() => throwError(() => new Error('network error')));
    fixture.detectChanges();

    expect(() => (component as unknown as { onExportClick: () => void }).onExportClick()).not.toThrow();
  });
});

describe('InstallmentPage — openViewer — Omega Viewer launcher integration (F-15)', () => {
  let fixture: ComponentFixture<InstallmentPage>;
  let component: InstallmentPage;
  let installmentService: FakeInstallmentService;
  let walletService: FakeWalletService;
  let omegaViewerLauncher: FakeOmegaViewerLauncher;

  const wallet: Wallet = {
    id: 'wallet-1',
    description: 'Main',
    budget: 1000,
    remaining: 500,
    startDate: '2026-01-01',
    closedDate: null,
    closed: false,
    effectiveMonth: '2026-01',
    state: 'PRODUCTION',
  };

  beforeEach(() => {
    installmentService = new FakeInstallmentService();
    walletService = new FakeWalletService();
    omegaViewerLauncher = new FakeOmegaViewerLauncher();

    TestBed.configureTestingModule({
      imports: [InstallmentPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: InstallmentService, useValue: installmentService },
        { provide: TagService, useClass: FakeTagService },
        { provide: WalletService, useValue: walletService },
        {
          provide: MatDialog,
          useValue: { open: vi.fn().mockReturnValue({ afterClosed: () => of(undefined) }) },
        },
        { provide: OmegaViewerLauncher, useValue: omegaViewerLauncher },
      ],
    });

    fixture = TestBed.createComponent(InstallmentPage);
    component = fixture.componentInstance;
  });

  function listItems() {
    return (component as unknown as { listItems: () => readonly { id: string; description: string }[] }).listItems();
  }

  it('opens the launcher with the INSTALLMENT ref and does NOT reload the list when the result is unmutated', () => {
    walletService.selectedWallet$.next(wallet);
    installmentService.installments$.next([buildInstallment({ id: 'inst-1' })]);
    fixture.detectChanges();
    installmentService.loadByWalletId.mockClear();

    const [item] = listItems();
    (component as unknown as { openViewer: (i: unknown) => void }).openViewer(item);

    expect(omegaViewerLauncher.open).toHaveBeenCalledWith({ kind: 'INSTALLMENT', id: 'inst-1' }, '2026-01');

    omegaViewerLauncher.result$.next({ mutated: false });

    expect(installmentService.loadByWalletId).not.toHaveBeenCalled();
  });

  it('reloads the wallet installments when the launcher result reports mutated:true', () => {
    walletService.selectedWallet$.next(wallet);
    installmentService.installments$.next([buildInstallment({ id: 'inst-1' })]);
    fixture.detectChanges();
    installmentService.loadByWalletId.mockClear();

    const [item] = listItems();
    (component as unknown as { openViewer: (i: unknown) => void }).openViewer(item);

    omegaViewerLauncher.result$.next({ mutated: true });

    expect(installmentService.loadByWalletId).toHaveBeenCalledWith('wallet-1');
  });

  it('opens the viewer from the description-row keyboard trigger (Enter) — role=button, tabindex=0', () => {
    walletService.selectedWallet$.next(wallet);
    installmentService.installments$.next([buildInstallment({ id: 'inst-1', description: 'Notebook' })]);
    fixture.detectChanges();

    const descriptionRow = fixture.nativeElement.querySelector('span[role="button"]');
    expect(descriptionRow).toBeTruthy();
    expect(descriptionRow.getAttribute('tabindex')).toBe('0');

    descriptionRow.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(omegaViewerLauncher.open).toHaveBeenCalledWith({ kind: 'INSTALLMENT', id: 'inst-1' }, '2026-01');
  });

  it('opens the viewer from the description-row keyboard trigger (Space)', () => {
    walletService.selectedWallet$.next(wallet);
    installmentService.installments$.next([buildInstallment({ id: 'inst-1', description: 'Notebook' })]);
    fixture.detectChanges();

    const descriptionRow = fixture.nativeElement.querySelector('span[role="button"]');
    descriptionRow.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));

    expect(omegaViewerLauncher.open).toHaveBeenCalledWith({ kind: 'INSTALLMENT', id: 'inst-1' }, '2026-01');
  });

  it('opens the viewer from the visibility icon button in the row actions cluster', () => {
    walletService.selectedWallet$.next(wallet);
    installmentService.installments$.next([buildInstallment({ id: 'inst-1', description: 'Notebook' })]);
    fixture.detectChanges();

    const viewButton = fixture.nativeElement.querySelector('button[title="View installment"]');
    expect(viewButton).toBeTruthy();

    viewButton.click();

    expect(omegaViewerLauncher.open).toHaveBeenCalledWith({ kind: 'INSTALLMENT', id: 'inst-1' }, '2026-01');
  });

  it('does not conflict with the notes-edit button — clicking notes does not open the viewer', () => {
    walletService.selectedWallet$.next(wallet);
    installmentService.installments$.next([buildInstallment({ id: 'inst-1', description: 'Notebook' })]);
    fixture.detectChanges();

    const notesButton = fixture.nativeElement.querySelector('button[title="Edit notes"]');
    expect(notesButton).toBeTruthy();

    notesButton.click();

    expect(omegaViewerLauncher.open).not.toHaveBeenCalled();
  });
});

describe('InstallmentPage — progress follows the wallet month', () => {
  let installmentService: FakeInstallmentService;
  let walletService: FakeWalletService;

  interface PageState {
    listItems: () => readonly {
      currentInstallment: number;
      progressPct: number;
      remainingAmount: number;
    }[];
    outstandingTotal: () => number;
    thisCycleTotal: () => number;
    scheduleMonths: () => readonly { label: string; total: number }[];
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

  function createPage(): PageState {
    const fixture = TestBed.createComponent(InstallmentPage);
    fixture.detectChanges();
    return fixture.componentInstance as unknown as PageState;
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    installmentService = new FakeInstallmentService();
    walletService = new FakeWalletService();
    const installment = buildInstallment({
      sourceEffectiveMonth: '2026-10',
      lastInstallmentDate: '2027-07',
    });
    installmentService.installments$.next([installment]);
    installmentService.allInstallments$.next([installment]);

    TestBed.configureTestingModule({
      imports: [InstallmentPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: InstallmentService, useValue: installmentService },
        { provide: TagService, useClass: FakeTagService },
        { provide: WalletService, useValue: walletService },
        { provide: MatDialog, useValue: { open: vi.fn() } },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // Same expectations under both clocks: the browser date must not matter.
  describe.each(['2026-12-15T12:00:00', '2031-05-15T12:00:00'])('with the clock at %s', (now) => {
    beforeEach(() => vi.setSystemTime(new Date(now)));

    it.each([
      { month: '2026-09', current: 0, cycle: 0, outstanding: 1000 },
      { month: '2026-11', current: 2, cycle: 100, outstanding: 800 },
      { month: '2026-12', current: 3, cycle: 100, outstanding: 700 },
      { month: '2027-01', current: 4, cycle: 100, outstanding: 600 },
      { month: '2027-08', current: 10, cycle: 0, outstanding: 0 },
    ])('counts charges for a $month wallet', ({ month, current, cycle, outstanding }) => {
      walletService.selectedWallet$.next(wallet(month));
      const page = createPage();

      expect(page.listItems()[0]).toMatchObject({
        currentInstallment: current,
        progressPct: current * 10,
        remainingAmount: outstanding,
      });
      expect(page.outstandingTotal()).toBe(outstanding);
      expect(page.thisCycleTotal()).toBe(cycle);
    });

    it('recomputes when the wallet is switched, without recreating the page', () => {
      walletService.selectedWallet$.next(wallet('2026-11'));
      const page = createPage();
      expect(page.listItems()[0]?.currentInstallment).toBe(2);
      expect(page.scheduleMonths()[0]).toMatchObject({ label: '11/26', total: 100 });
      expect(page.scheduleMonths()).toHaveLength(9);

      walletService.selectedWallet$.next(wallet('2027-01'));

      expect(page.listItems()[0]?.currentInstallment).toBe(4);
      expect(page.outstandingTotal()).toBe(600);
      expect(page.scheduleMonths()[0]?.label).toBe('01/27');
      expect(page.scheduleMonths()).toHaveLength(7);

      walletService.selectedWallet$.next(wallet('2027-08'));

      expect(page.thisCycleTotal()).toBe(0);
      expect(page.scheduleMonths()).toEqual([]);
    });
  });

  it('falls back to the browser month while no wallet is selected', () => {
    vi.setSystemTime(new Date('2027-02-15T12:00:00'));

    const page = createPage();

    expect(page.listItems()[0]?.currentInstallment).toBe(5);
    expect(page.scheduleMonths()[0]?.label).toBe('02/27');
  });
});

describe('InstallmentPage — split button', () => {
  let fixture: ComponentFixture<InstallmentPage>;
  let installmentService: FakeInstallmentService;
  let walletService: FakeWalletService;
  let httpMock: HttpTestingController;
  let createdShare: Share | null;
  let dialogResult: Share | undefined;
  const open = vi.fn(() => ({
    componentInstance: { createdShare: () => createdShare },
    afterClosed: () => of(dialogResult),
  }));
  const toast = { show: vi.fn() };
  const wallet = { id: 'wallet-1', effectiveMonth: '2026-03' } as Wallet;

  beforeEach(() => {
    createdShare = null;
    dialogResult = undefined;
    open.mockClear();
    toast.show.mockClear();
    installmentService = new FakeInstallmentService();
    walletService = new FakeWalletService();

    TestBed.configureTestingModule({
      imports: [InstallmentPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: InstallmentService, useValue: installmentService },
        { provide: TagService, useValue: new FakeTagService() },
        { provide: WalletService, useValue: walletService },
        { provide: MatDialog, useValue: { open } },
        { provide: ToastService, useValue: toast },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    walletService.selectedWallet$.next(wallet);
    installmentService.installments$.next([
      buildInstallment({ sourceWalletId: null, shared: true, effectiveInstallmentValue: 50 }),
    ]);
    fixture = TestBed.createComponent(InstallmentPage);
    fixture.detectChanges();
  });

  function answer(shares: readonly Partial<Share>[]): void {
    httpMock.expectOne('/api/shares').flush(shares);
    fixture.detectChanges();
  }

  function splitButton(): HTMLButtonElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector('[aria-label="Split Notebook"]');
  }

  const share = (overrides: Partial<Share>): Partial<Share> => ({
    id: 'share-1',
    sourceType: 'INSTALLMENT',
    sourceId: 'inst-1',
    status: 'ACTIVE',
    stoppedFromMonth: null,
    ...overrides,
  });

  it('is hidden while shares load and shown once they arrive empty', () => {
    expect(splitButton()).toBeNull();

    answer([]);

    expect(splitButton()?.textContent?.trim()).toBe('Split');
  });

  it.each([
    { name: 'active share', shares: [share({})], visible: false },
    { name: 'stopped share', shares: [share({ stoppedFromMonth: '2026-01' })], visible: false },
    { name: 'reverted share', shares: [share({ status: 'REVERTED' })], visible: true },
    { name: 'share of another type', shares: [share({ sourceType: 'EXPENSE' })], visible: true },
  ])('$name: visible $visible', (c) => {
    answer(c.shares);

    expect(splitButton() !== null).toBe(c.visible);
  });

  it('R4-10: a standalone installment without the field at all has the button', () => {
    const standalone: Partial<Installment> = buildInstallment();
    delete (standalone as { sourceWalletId?: unknown }).sourceWalletId;
    installmentService.installments$.next([standalone as Installment]);
    answer([]);

    expect(splitButton()).not.toBeNull();
  });

  it('R4-10: an expense-born installment has no button', () => {
    installmentService.installments$.next([buildInstallment({ sourceWalletId: 'wallet-1' })]);
    answer([]);

    expect(fixture.nativeElement.querySelectorAll('.installment-alloc')).toHaveLength(1);
    expect(splitButton()).toBeNull();
  });

  it('R4-10: the click handler refuses an expense-born installment too', () => {
    installmentService.installments$.next([buildInstallment({ sourceWalletId: 'wallet-1' })]);
    answer([]);
    const page = fixture.componentInstance;

    page['onSplitClick'](page['listItems']()[0]!);

    expect(open).not.toHaveBeenCalled();
  });

  it('stays hidden when the shares fail to load', () => {
    httpMock.expectOne('/api/shares').flush('boom', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(splitButton()).toBeNull();
  });

  it('is hidden without a wallet', () => {
    answer([]);
    walletService.selectedWallet$.next(null);
    fixture.detectChanges();

    expect(splitButton()).toBeNull();
  });

  it('opens the dialog with the full values, not the effective ones', () => {
    answer([]);
    splitButton()!.click();

    expect(open).toHaveBeenCalledWith(
      InteractiveShareDialogComponent,
      expect.objectContaining({
        data: {
          walletId: 'wallet-1',
          payers: [],
          source: {
            sourceType: 'INSTALLMENT',
            id: 'inst-1',
            name: 'Notebook',
            currency: 'BRL',
            originalValue: 1000,
            installmentValue: 100,
          },
        },
      }),
    );
  });

  it('does nothing when the dialog closes without creating', () => {
    answer([]);
    installmentService.loadByWalletId.mockClear();
    splitButton()!.click();

    httpMock.expectNone('/api/shares');
    expect(installmentService.loadByWalletId).not.toHaveBeenCalled();
    expect(toast.show).not.toHaveBeenCalled();
  });

  it.each(['result', 'closed without result'])(
    'reloads shares, payers and installments after creating (%s)',
    (how) => {
      answer([]);
      installmentService.loadByWalletId.mockClear();
      const payers = vi.spyOn(walletService, 'findPayersByWalletId');
      createdShare = share({}) as Share;
      dialogResult = how === 'result' ? createdShare : undefined;

      splitButton()!.click();
      fixture.detectChanges();

      expect(payers).toHaveBeenCalledWith('wallet-1');
      expect(installmentService.loadByWalletId).toHaveBeenCalledWith('wallet-1');
      expect(toast.show).toHaveBeenCalledWith('Split created');
      answer([share({})]);
      expect(splitButton()).toBeNull();
    },
  );
});
