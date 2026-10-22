import { TestBed } from '@angular/core/testing';

import { Wallet } from '../../models/wallet';
import { WalletDetailComponent } from './wallet-detail.component';

const baseWallet: Wallet = {
  id: 'wallet-1234567',
  description: 'Abril 2026',
  budget: 5000,
  remaining: 3200,
  startDate: '2026-04-01',
  closedDate: '2026-04-30',
  closed: false,
  effectiveMonth: '2026-04',
  state: 'PRODUCTION',
};

function render(wallet: Wallet): HTMLElement {
  const fixture = TestBed.createComponent(WalletDetailComponent);
  fixture.componentRef.setInput('wallet', wallet);
  fixture.detectChanges();
  return fixture.nativeElement;
}

describe('WalletDetailComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [WalletDetailComponent] }).compileComponents();
  });

  it('renders "Closed" for a closed PRODUCTION wallet', () => {
    const element = render({ ...baseWallet, closed: true });

    const pill = element.querySelector('.ew-bigwallet-top .ew-pill') as HTMLElement;
    expect(pill.textContent?.trim()).toBe('Closed');
    expect(pill.classList).toContain('ew-pill--closed');
    expect(element.querySelector('.ew-bigwallet-meta')?.textContent).toContain('Closed');
  });

  it('renders "In review" for a REVIEW wallet', () => {
    const element = render({ ...baseWallet, closed: true, state: 'REVIEW' });

    const pill = element.querySelector('.ew-bigwallet-top .ew-pill') as HTMLElement;
    expect(pill.textContent?.trim()).toBe('In review');
  });

  it('renders "Open" for an open PRODUCTION wallet', () => {
    const element = render(baseWallet);

    expect(element.querySelector('.ew-bigwallet-top .ew-pill')?.textContent?.trim()).toBe('Open');
  });
});
