import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Wallet } from '../../models/wallet';
import { WalletPhaseBannerComponent } from './wallet-phase-banner.component';

const baseWallet: Wallet = {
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

describe('WalletPhaseBannerComponent', () => {
  let fixture: ComponentFixture<WalletPhaseBannerComponent>;

  function setUp(wallet: Wallet): HTMLElement {
    fixture = TestBed.createComponent(WalletPhaseBannerComponent);
    fixture.componentRef.setInput('wallet', wallet);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [WalletPhaseBannerComponent] }).compileComponents();
  });

  it('renders the closed copy with a solid "Move to review" button', () => {
    const element = setUp({ ...baseWallet, closed: true });

    expect(element.querySelector('.wpb-banner-title')?.textContent).toContain('Abril 2026 is closed');
    const button = element.querySelector('button.wpb-btn--solid') as HTMLButtonElement;
    expect(button.textContent?.trim()).toBe('Move to review');
    expect(element.querySelector('[role="status"]')).toBeTruthy();
  });

  it('renders the review copy with a ghost "Complete wallet" button and no pulse', () => {
    const element = setUp({ ...baseWallet, closed: true, state: 'REVIEW' });

    expect(element.querySelector('.wpb-banner-title')?.textContent).toContain('is in review');
    expect(element.querySelector('button.wpb-btn--ghost')?.textContent?.trim()).toBe('Complete wallet');
    expect(element.querySelector('.wpb-dot--pulse')).toBeNull();
  });

  it('renders the completed copy neutral and without a button', () => {
    const element = setUp({ ...baseWallet, closed: true, state: 'COMPLETED' });

    expect(element.querySelector('.wpb-banner-title')?.textContent).toContain('is completed');
    expect(element.querySelector('.wpb-banner--neutral')).toBeTruthy();
    expect(element.querySelector('button')).toBeNull();
  });

  it.each<[string, Wallet]>([
    ['OPEN', baseWallet],
    ['PREVIEW', { ...baseWallet, state: 'PREVIEW' }],
  ])('renders nothing for %s', (_phase, wallet) => {
    const element = setUp(wallet);

    expect(element.querySelector('.wpb-banner')).toBeNull();
  });

  it('emits advance when the action button is clicked', () => {
    const element = setUp({ ...baseWallet, closed: true });
    const spy = vi.fn();
    fixture.componentInstance.advance.subscribe(spy);

    (element.querySelector('button.wpb-btn') as HTMLButtonElement).click();

    expect(spy).toHaveBeenCalledTimes(1);
  });
});
