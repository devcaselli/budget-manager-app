import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { Wallet } from '../../models/wallet';
import { WalletListComponent } from './wallet-list.component';

const productionWallet: Wallet = {
  id: 'wallet-1',
  description: 'Abril 2026',
  budget: 5000,
  remaining: 3200,
  startDate: '2026-04-01',
  closedDate: null,
  closed: false,
  effectiveMonth: '2026-04',
  state: 'PRODUCTION',
};

const reviewWallet: Wallet = {
  ...productionWallet,
  id: 'wallet-2',
  state: 'REVIEW',
};

const closedProductionWallet: Wallet = {
  ...productionWallet,
  id: 'wallet-3',
  closed: true,
};

const previewWallet: Wallet = {
  ...productionWallet,
  id: 'wallet-4',
  state: 'PREVIEW',
};

const completedWallet: Wallet = {
  ...productionWallet,
  id: 'wallet-5',
  closed: true,
  state: 'COMPLETED',
};

describe('WalletListComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WalletListComponent],
    }).compileComponents();
  });

  it('should show the "Send to review" button for an open PRODUCTION wallet', () => {
    const fixture = TestBed.createComponent(WalletListComponent);
    fixture.componentRef.setInput('wallets', [productionWallet]);
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector('.wl-review-btn');
    expect(button).toBeTruthy();
  });

  it('should hide the "Send to review" button for a non-PRODUCTION wallet', () => {
    const fixture = TestBed.createComponent(WalletListComponent);
    fixture.componentRef.setInput('wallets', [reviewWallet]);
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector('.wl-review-btn');
    expect(button).toBeNull();
  });

  it('should emit walletReview with the wallet and not trigger row selection', () => {
    const fixture = TestBed.createComponent(WalletListComponent);
    fixture.componentRef.setInput('wallets', [productionWallet]);
    fixture.detectChanges();

    let emitted: Wallet | undefined;
    let selected: Wallet | undefined;
    fixture.componentInstance.walletReview.subscribe((wallet) => (emitted = wallet));
    fixture.componentInstance.walletSelect.subscribe((wallet) => (selected = wallet));

    const button = fixture.debugElement.query(By.css('.wl-review-btn'));
    button.triggerEventHandler('click', new MouseEvent('click'));

    expect(emitted).toEqual(productionWallet);
    expect(selected).toBeUndefined();
  });

  it('should show the "Closed" pill and "Move to review" for a closed PRODUCTION wallet, with no "Reopen"', () => {
    const fixture = TestBed.createComponent(WalletListComponent);
    fixture.componentRef.setInput('wallets', [closedProductionWallet]);
    fixture.detectChanges();

    const pill = fixture.nativeElement.querySelector('.ew-pill') as HTMLElement;
    const advance = fixture.nativeElement.querySelector('.wl-advance-btn') as HTMLElement;
    expect(pill.textContent?.trim()).toBe('Closed');
    expect(pill.classList).toContain('ew-pill--closed');
    expect(advance.textContent?.trim()).toBe('Move to review');
    expect(fixture.nativeElement.textContent).not.toContain('Reopen');
    expect(fixture.nativeElement.querySelector('.wl-review-btn')).toBeNull();
  });

  it('should show the "In review" pill and "Complete" for a REVIEW wallet', () => {
    const fixture = TestBed.createComponent(WalletListComponent);
    fixture.componentRef.setInput('wallets', [reviewWallet]);
    fixture.detectChanges();

    const pill = fixture.nativeElement.querySelector('.ew-pill') as HTMLElement;
    const advance = fixture.nativeElement.querySelector('.wl-advance-btn') as HTMLElement;
    expect(pill.textContent?.trim()).toBe('In review');
    expect(advance.textContent?.trim()).toBe('Complete');
  });

  it('should show the "Completed" pill and no action button for a COMPLETED wallet', () => {
    const fixture = TestBed.createComponent(WalletListComponent);
    fixture.componentRef.setInput('wallets', [completedWallet]);
    fixture.detectChanges();

    const pill = fixture.nativeElement.querySelector('.ew-pill') as HTMLElement;
    expect(pill.textContent?.trim()).toBe('Completed');
    expect(pill.classList).toContain('ew-pill--done');
    expect(fixture.nativeElement.querySelector('.wl-review-btn, .wl-advance-btn, .wl-promote-btn')).toBeNull();
  });

  it('should show the "Open" pill for an open PRODUCTION wallet', () => {
    const fixture = TestBed.createComponent(WalletListComponent);
    fixture.componentRef.setInput('wallets', [productionWallet]);
    fixture.detectChanges();

    const pill = fixture.nativeElement.querySelector('.ew-pill') as HTMLElement;
    expect(pill.textContent?.trim()).toBe('Open');
    expect(fixture.nativeElement.querySelector('.wl-advance-btn')).toBeNull();
  });

  it('should emit walletAdvance with the wallet and not trigger row selection', () => {
    const fixture = TestBed.createComponent(WalletListComponent);
    fixture.componentRef.setInput('wallets', [closedProductionWallet]);
    fixture.detectChanges();

    let emitted: Wallet | undefined;
    let selected: Wallet | undefined;
    fixture.componentInstance.walletAdvance.subscribe((wallet) => (emitted = wallet));
    fixture.componentInstance.walletSelect.subscribe((wallet) => (selected = wallet));

    const button = fixture.debugElement.query(By.css('.wl-advance-btn'));
    const event = new MouseEvent('click');
    const stopPropagation = vi.spyOn(event, 'stopPropagation');
    button.triggerEventHandler('click', event);

    expect(emitted).toEqual(closedProductionWallet);
    expect(stopPropagation).toHaveBeenCalled();
    expect(selected).toBeUndefined();
  });

  it('should show the "Move to production" button only for a PREVIEW wallet', () => {
    const fixture = TestBed.createComponent(WalletListComponent);
    fixture.componentRef.setInput('wallets', [previewWallet]);
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector('.wl-promote-btn');
    expect(button).toBeTruthy();
  });

  it('should hide the "Move to production" button for a PRODUCTION wallet', () => {
    const fixture = TestBed.createComponent(WalletListComponent);
    fixture.componentRef.setInput('wallets', [productionWallet]);
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector('.wl-promote-btn');
    expect(button).toBeNull();
  });

  it('should emit walletPromote with the wallet and not trigger row selection', () => {
    const fixture = TestBed.createComponent(WalletListComponent);
    fixture.componentRef.setInput('wallets', [previewWallet]);
    fixture.detectChanges();

    let emitted: Wallet | undefined;
    let selected: Wallet | undefined;
    fixture.componentInstance.walletPromote.subscribe((wallet) => (emitted = wallet));
    fixture.componentInstance.walletSelect.subscribe((wallet) => (selected = wallet));

    const button = fixture.debugElement.query(By.css('.wl-promote-btn'));
    button.triggerEventHandler('click', new MouseEvent('click'));

    expect(emitted).toEqual(previewWallet);
    expect(selected).toBeUndefined();
  });
});
