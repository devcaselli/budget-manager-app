import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { Payer } from '@features/payer/models/payer';
import { Share } from '@features/share/models/share';
import { ShareSplitSource } from '@features/share/models/share-split-source';

import {
  InteractiveShareDialogComponent,
  InteractiveShareDialogData,
} from './interactive-share-dialog.component';

function buildPayer(overrides: Partial<Payer> = {}): Payer {
  return {
    id: 'payer-1',
    name: 'Maria',
    type: 'STANDING',
    walletId: 'wallet-1',
    subscriptionId: null,
    paymentDate: '2026-06-01',
    globalValue: null,
    walletValue: 0,
    activeShareAmount: 0,
    currency: 'BRL',
    deleted: false,
    ...overrides,
  };
}

function buildShare(overrides: Partial<Share> = {}): Share {
  return {
    id: 'share-1',
    walletId: 'wallet-1',
    sourceType: 'EXPENSE',
    sourceId: 'expense-1',
    sourceName: 'Some expense',
    totalAmount: 100,
    ownerShare: 70,
    ownerRatio: 0.7,
    currency: 'BRL',
    status: 'ACTIVE',
    quotas: [{ payerId: 'payer-1', payerName: 'Maria', ratio: 0.3, amount: 30, monthlyAmount: 30, paymentIds: [] }],
    paymentIds: [],
    createdAt: '2026-06-01T10:00:00Z',
    revertedAt: null,
    stoppedFromMonth: null,
    ...overrides,
  };
}

describe('InteractiveShareDialogComponent', () => {
  let fixture: ComponentFixture<InteractiveShareDialogComponent>;
  let component: InteractiveShareDialogComponent;
  let httpMock: HttpTestingController;
  let dialogRef: { close: ReturnType<typeof vi.fn<(result?: Share) => void>> };
  let dialogData: InteractiveShareDialogData;

  function setup(payers: readonly Payer[] = [buildPayer()]): void {
    dialogRef = { close: vi.fn<(result?: Share) => void>() };
    dialogData = {
      walletId: 'wallet-1',
      source: { sourceType: 'EXPENSE', id: 'expense-1', name: 'Groceries', cost: 100, currency: 'BRL' },
      payers,
    };

    TestBed.configureTestingModule({
      imports: [InteractiveShareDialogComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: dialogData },
      ],
    });

    fixture = TestBed.createComponent(InteractiveShareDialogComponent);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  }

  afterEach(() => {
    httpMock?.verify({ ignoreCancelled: true });
  });

  describe('EXISTING mode (default)', () => {
    beforeEach(() => setup());

    it('starts on step 0 with EXISTING mode', () => {
      expect(component['currentStep']()).toBe(0);
      expect(component['modeValue']()).toBe('EXISTING');
    });

    it('selecting a payer sets payerId and advances to step 1', () => {
      component['selectPayer']('payer-1');

      expect(component['form'].controls.payerId.value).toBe('payer-1');
      expect(component['currentStep']()).toBe(1);
      expect(component['selectedPayer']()?.name).toBe('Maria');
    });

    it('recomputes ownerAmount reactively as the amount changes', () => {
      component['selectPayer']('payer-1');

      component['form'].controls.amount.setValue(30);
      expect(component['ownerAmount']()).toBe(70);

      component['form'].controls.amount.setValue(100);
      expect(component['ownerAmount']()).toBe(0);

      component['form'].controls.amount.setValue(0.01);
      expect(component['ownerAmount']()).toBe(99.99);
    });

    it('isFullyPassedOn flags once the payer share covers the whole cost, and renders the warning (D9)', () => {
      component['selectPayer']('payer-1');

      component['form'].controls.amount.setValue(30);
      expect(component['isFullyPassedOn']()).toBe(false);
      expect(fixture.nativeElement.querySelector('.isd__warn')).toBeNull();

      component['form'].controls.amount.setValue(100);
      fixture.detectChanges();
      expect(component['isFullyPassedOn']()).toBe(true);
      expect(fixture.nativeElement.querySelector('.isd__warn')).toBeTruthy();
    });

    it('rejects amount of 0, accepts within (0, cost], rejects above cost', () => {
      const amount = component['form'].controls.amount;

      amount.setValue(0);
      expect(amount.valid).toBe(false);

      amount.setValue(50);
      expect(amount.valid).toBe(true);

      amount.setValue(100);
      expect(amount.valid).toBe(true);

      amount.setValue(100.01);
      expect(amount.valid).toBe(false);
    });

    it('submit() sends the expected CreateShareRequest and advances to the success step', () => {
      component['selectPayer']('payer-1');
      component['form'].controls.amount.setValue(30);

      component['submit']();

      const request = httpMock.expectOne('/api/shares');
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({
        walletId: 'wallet-1',
        sourceType: 'EXPENSE',
        sourceId: 'expense-1',
        totalAmount: 100,
        currency: 'BRL',
        ownerShare: 70,
        quotas: [{ payerId: 'payer-1', amount: 30 }],
      });

      request.flush(buildShare());

      expect(component['currentStep']()).toBe(2);
      expect(component['createdShare']()?.id).toBe('share-1');
    });

    it('stays on step 1 and shows an error when create fails', () => {
      component['selectPayer']('payer-1');
      component['form'].controls.amount.setValue(30);
      component['submit']();

      const request = httpMock.expectOne('/api/shares');
      request.flush('error', { status: 500, statusText: 'Server Error' });

      expect(component['currentStep']()).toBe(1);
      expect(component['errorMessage']()).toBeTruthy();
    });

    it('close() closes the dialog with the created share', () => {
      component['createdShare'].set(buildShare());
      component['close']();

      expect(dialogRef.close).toHaveBeenCalledWith(buildShare());
    });
  });

  describe('TRANSIENT mode', () => {
    beforeEach(() => setup());

    it('switching to TRANSIENT clears payerId and shows the name form', () => {
      component['selectMode']('TRANSIENT');

      expect(component['modeValue']()).toBe('TRANSIENT');
      expect(component['form'].controls.payerId.value).toBe('');
    });

    it('continueTransient() is blocked until a name is entered', () => {
      component['selectMode']('TRANSIENT');
      component['continueTransient']();
      expect(component['currentStep']()).toBe(0);

      component['form'].controls.transientName.setValue('João');
      component['continueTransient']();
      expect(component['currentStep']()).toBe(1);
      expect(component['payerDisplayName']()).toBe('João');
    });

    it('submit() sends a transient_ quota with no payerId', () => {
      component['selectMode']('TRANSIENT');
      component['form'].controls.transientName.setValue('João');
      component['continueTransient']();
      component['form'].controls.amount.setValue(20);

      component['submit']();

      const request = httpMock.expectOne('/api/shares');
      expect(request.request.body).toEqual({
        walletId: 'wallet-1',
        sourceType: 'EXPENSE',
        sourceId: 'expense-1',
        totalAmount: 100,
        currency: 'BRL',
        ownerShare: 80,
        quotas: [{ transient_: { name: 'João' }, amount: 20 }],
      });

      request.flush(buildShare({ id: 'share-2' }));
    });
  });

  describe('NEW mode (create a permanent payer)', () => {
    beforeEach(() => setup());

    it('continueNewPayer() is blocked until a name is entered', () => {
      component['selectMode']('NEW');
      component['continueNewPayer']();
      expect(component['currentStep']()).toBe(0);

      component['form'].controls.newPayerName.setValue('Carla');
      component['continueNewPayer']();
      expect(component['currentStep']()).toBe(1);
      expect(component['payerDisplayName']()).toBe('Carla');
    });

    it('submit() creates the payer first, then the share using the new payerId', () => {
      component['selectMode']('NEW');
      component['form'].controls.newPayerName.setValue('Carla');
      component['continueNewPayer']();
      component['form'].controls.amount.setValue(40);

      component['submit']();

      const payerRequest = httpMock.expectOne('/api/payers');
      expect(payerRequest.request.method).toBe('POST');
      expect(payerRequest.request.body).toEqual({
        name: 'Carla',
        type: 'STANDING',
        paymentDate: expect.any(String),
      });
      payerRequest.flush(buildPayer({ id: 'payer-new', name: 'Carla' }));

      const shareRequest = httpMock.expectOne('/api/shares');
      expect(shareRequest.request.body).toEqual({
        walletId: 'wallet-1',
        sourceType: 'EXPENSE',
        sourceId: 'expense-1',
        totalAmount: 100,
        currency: 'BRL',
        ownerShare: 60,
        quotas: [{ payerId: 'payer-new', amount: 40 }],
      });
      shareRequest.flush(buildShare({ id: 'share-3' }));

      expect(component['currentStep']()).toBe(2);
      expect(component['createdShare']()?.id).toBe('share-3');
    });
  });

  describe('empty payer list', () => {
    beforeEach(() => setup([]));

    it('still allows TRANSIENT mode when there are no existing payers', () => {
      expect(dialogData.payers).toHaveLength(0);
      component['selectMode']('TRANSIENT');
      expect(component['modeValue']()).toBe('TRANSIENT');
    });
  });

  it('cancel (no result) does not call close with a value when dialogRef.close() is invoked directly with no arg', () => {
    setup();
    dialogRef.close();
    expect(dialogRef.close).toHaveBeenCalledWith();
  });
});

describe('InteractiveShareDialogComponent — installment and subscription sources', () => {
  let fixture: ComponentFixture<InteractiveShareDialogComponent>;
  let component: InteractiveShareDialogComponent;
  let httpMock: HttpTestingController;

  const notebook: ShareSplitSource = {
    sourceType: 'INSTALLMENT',
    id: 'inst-1',
    name: 'Notebook',
    currency: 'BRL',
    originalValue: 1000,
    installmentValue: 333.33,
  };

  function subscription(registeredAmount: number): ShareSplitSource {
    return {
      sourceType: 'SUBSCRIPTION',
      id: 'sub-1',
      name: 'Netflix',
      currency: 'BRL',
      visibleAmount: 60,
      registeredAmount,
    };
  }

  function setup(source: ShareSplitSource, payers: readonly Payer[] = [buildPayer()]): void {
    TestBed.configureTestingModule({
      imports: [InteractiveShareDialogComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
        { provide: MAT_DIALOG_DATA, useValue: { walletId: 'wallet-1', source, payers } },
      ],
    });
    fixture = TestBed.createComponent(InteractiveShareDialogComponent);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  }

  function submitAmount(amount: number): unknown {
    component['selectPayer']('payer-1');
    component['form'].controls.amount.setValue(amount);
    fixture.detectChanges();
    component['submit']();
    const request = httpMock.expectOne('/api/shares');
    request.flush(buildShare());
    return request.request.body;
  }

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  }

  afterEach(() => httpMock.verify());

  it.each([
    { typed: 111.11, payer: 333.33, owner: 666.67 },
    { typed: 100, payer: 300, owner: 700 },
    { typed: 333.33, payer: 1000, owner: 0 },
  ])('installment: $typed/mo of 333.33 sends quota $payer and owner $owner', (c) => {
    setup(notebook);

    expect(submitAmount(c.typed)).toEqual({
      walletId: 'wallet-1',
      sourceType: 'INSTALLMENT',
      sourceId: 'inst-1',
      totalAmount: 1000,
      currency: 'BRL',
      ownerShare: c.owner,
      quotas: [{ payerId: 'payer-1', amount: c.payer }],
    });
  });

  it('installment: shortcuts and limit are over the monthly charge', () => {
    setup(notebook);

    expect(component['amountShortcuts'].map((s) => s.value)).toEqual([166.67, 333.33, 111.11]);
    component['form'].controls.amount.setValue(333.34);
    expect(component['form'].controls.amount.valid).toBe(false);
  });

  it('installment: shows the matching amounts over the whole purchase', () => {
    setup(notebook);
    component['selectPayer']('payer-1');
    component['form'].controls.amount.setValue(111.11);
    fixture.detectChanges();

    expect(text()).toContain('Whole purchase');
    expect(text()).toContain('333,33');
    expect(text()).toContain('666,67');
  });

  it('installment: offers no one-off tab and no transient payer', () => {
    setup(notebook, [
      buildPayer(),
      buildPayer({ id: 'payer-2', name: 'Once', type: 'TRANSIENT' }),
    ]);

    expect(text()).not.toContain('One-off');
    expect(text()).toContain('Maria');
    expect(text()).not.toContain('Once');
  });

  it('subscription with the same price: sends the typed amounts', () => {
    setup(subscription(60));

    expect(submitAmount(20)).toEqual({
      walletId: 'wallet-1',
      sourceType: 'SUBSCRIPTION',
      sourceId: 'sub-1',
      totalAmount: 60,
      currency: 'BRL',
      ownerShare: 40,
      quotas: [{ payerId: 'payer-1', amount: 20 }],
    });
    expect(text()).not.toContain('Recorded at the current price');
  });

  it('subscription with a different current price: keeps the proportion and says so', () => {
    setup(subscription(70));
    component['selectPayer']('payer-1');
    component['form'].controls.amount.setValue(20);
    fixture.detectChanges();
    expect(text()).toContain('Recorded at the current price');
    expect(text()).toContain('70,00');

    expect(submitAmount(20)).toEqual({
      walletId: 'wallet-1',
      sourceType: 'SUBSCRIPTION',
      sourceId: 'sub-1',
      totalAmount: 70,
      currency: 'BRL',
      ownerShare: 46.67,
      quotas: [{ payerId: 'payer-1', amount: 23.33 }],
    });
  });

  it('subscription: paying the whole visible price passes on the whole current price', () => {
    setup(subscription(70));

    expect(submitAmount(60)).toMatchObject({ ownerShare: 0, quotas: [{ amount: 70 }] });
  });
});

describe('InteractiveShareDialogComponent — review round 1', () => {
  let fixture: ComponentFixture<InteractiveShareDialogComponent>;
  let component: InteractiveShareDialogComponent;
  let httpMock: HttpTestingController;
  let dialogRef: { close: ReturnType<typeof vi.fn>; disableClose?: boolean };

  const expense: ShareSplitSource = {
    sourceType: 'EXPENSE',
    id: 'expense-1',
    name: 'Groceries',
    currency: 'BRL',
    cost: 100,
  };
  const payers = [buildPayer(), buildPayer({ id: 'payer-2', name: 'Once', type: 'TRANSIENT' })];

  function configure(source: ShareSplitSource = expense): void {
    dialogRef = { close: vi.fn() };
    TestBed.configureTestingModule({
      imports: [InteractiveShareDialogComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: { walletId: 'wallet-1', source, payers } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
  }

  function create(source: ShareSplitSource = expense): void {
    configure(source);
    open();
  }

  function open(): void {
    fixture = TestBed.createComponent(InteractiveShareDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function fill(mode: 'EXISTING' | 'NEW' = 'EXISTING'): void {
    if (mode === 'NEW') {
      component['selectMode']('NEW');
      component['form'].controls.newPayerName.setValue('Ana');
      component['continueNewPayer']();
    } else {
      component['selectPayer']('payer-1');
    }
    component['form'].controls.amount.setValue(30);
    fixture.detectChanges();
  }

  /** What Enter in the amount field does, without waiting for the button to disable. */
  function pressEnter(): void {
    (fixture.nativeElement as HTMLElement)
      .querySelector('form.isd__step--amount')!
      .dispatchEvent(new Event('submit'));
  }

  function element(selector: string): HTMLButtonElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector(selector);
  }

  const failure = { status: 500, statusText: 'Server Error' };

  afterEach(() => httpMock.verify());

  it('R4-01: a subscription offers no one-off tab and no transient payer', () => {
    create({
      sourceType: 'SUBSCRIPTION',
      id: 'sub-1',
      name: 'Netflix',
      currency: 'BRL',
      visibleAmount: 60,
      registeredAmount: 60,
    });
    const text = (fixture.nativeElement as HTMLElement).textContent!;

    expect(text).not.toContain('One-off');
    expect(text).toContain('Maria');
    expect(text).not.toContain('Once');
  });

  it('R4-01: an expense keeps both', () => {
    create();
    const text = (fixture.nativeElement as HTMLElement).textContent!;

    expect(text).toContain('One-off');
    expect(text).toContain('Once');
  });

  it('R4-04: a repeated submit with an existing payer sends one POST', () => {
    create();
    fill();

    pressEnter();
    pressEnter();

    httpMock.expectOne('/api/shares').flush(buildShare());
    pressEnter();
    httpMock.expectNone('/api/shares');
  });

  it('R4-04: a repeated submit with a new payer creates one payer', () => {
    create();
    fill('NEW');

    pressEnter();
    pressEnter();

    httpMock.expectOne('/api/payers').flush(buildPayer({ id: 'payer-9' }));
    pressEnter();
    httpMock.expectOne('/api/shares').flush(buildShare());
  });

  it('R4-04: a failed create releases the submit', () => {
    create();
    fill();
    pressEnter();
    httpMock.expectOne('/api/shares').flush('boom', failure);

    pressEnter();

    httpMock.expectOne('/api/shares').flush(buildShare());
    expect(component['currentStep']()).toBe(2);
  });

  it.each([
    { name: 'success', fail: false },
    { name: 'error', fail: true },
  ])('R4-07: cannot be closed while submitting, released on $name', ({ fail }) => {
    create();
    fill();

    pressEnter();
    fixture.detectChanges();

    expect(dialogRef.disableClose).toBe(true);
    expect(element('.isd__close')!.disabled).toBe(true);

    const request = httpMock.expectOne('/api/shares');
    if (fail) request.flush('boom', failure);
    else request.flush(buildShare());
    fixture.detectChanges();

    expect(dialogRef.disableClose).toBe(false);
    expect(element('.isd__close')!.disabled).toBe(false);
  });

  it('R4-07: stays locked between the new payer and the share, released if the payer fails', () => {
    create();
    fill('NEW');
    pressEnter();
    httpMock.expectOne('/api/payers').flush(buildPayer({ id: 'payer-9' }));
    expect(dialogRef.disableClose).toBe(true);
    component['goBackToPayer']();
    fixture.detectChanges();
    const cancel = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.isd__actions button'),
    ).find((button) => button.textContent!.trim() === 'Cancel')!;
    expect(cancel.disabled).toBe(true);
    httpMock.expectOne('/api/shares').flush('boom', failure);
    expect(dialogRef.disableClose).toBe(false);

    component['continueNewPayer']();
    fixture.detectChanges();
    pressEnter();
    httpMock.expectOne('/api/payers').flush('boom', failure);
    expect(dialogRef.disableClose).toBe(false);
  });

  it('R4-06: an error from an earlier attempt is gone when the dialog opens again', () => {
    configure();
    open();
    fill();
    pressEnter();
    httpMock.expectOne('/api/shares').flush('boom', failure);
    fixture.detectChanges();
    expect(component['errorMessage']()).toBeTruthy();
    fixture.destroy();

    open();
    fill();

    expect(component['errorMessage']()).toBeNull();
    expect(element('.isd__error')).toBeNull();
  });
});
