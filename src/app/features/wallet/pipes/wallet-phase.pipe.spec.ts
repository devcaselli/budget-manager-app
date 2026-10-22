import { WalletPhasePipe } from './wallet-phase.pipe';

describe('WalletPhasePipe', () => {
  const pipe = new WalletPhasePipe();

  it('derives CLOSED for a closed PRODUCTION wallet', () => {
    expect(pipe.transform({ state: 'PRODUCTION', closed: true })).toBe('CLOSED');
  });

  it('derives OPEN for an open PRODUCTION wallet', () => {
    expect(pipe.transform({ state: 'PRODUCTION', closed: false })).toBe('OPEN');
  });

  it('derives COMPLETED regardless of the closed flag', () => {
    expect(pipe.transform({ state: 'COMPLETED', closed: true })).toBe('COMPLETED');
  });
});
