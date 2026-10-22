import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { of, Subject, throwError } from 'rxjs';

import { ToastService } from '@shared/services/toast.service';

import { Wallet } from '../models/wallet';
import { WalletPhaseActionsService } from './wallet-phase-actions.service';
import { WalletService } from './wallet.service';

const openWallet: Wallet = {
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
const closedWallet: Wallet = { ...openWallet, closed: true, closedDate: '2026-04-30' };
const reviewWallet: Wallet = { ...closedWallet, state: 'REVIEW' };
const completedWallet: Wallet = { ...closedWallet, state: 'COMPLETED' };
const previewWallet: Wallet = { ...openWallet, state: 'PREVIEW' };

describe('WalletPhaseActionsService', () => {
  let service: WalletPhaseActionsService;
  let dialog: { open: ReturnType<typeof vi.fn> };
  let walletService: {
    advancePhase: ReturnType<typeof vi.fn>;
    loadWallets: ReturnType<typeof vi.fn>;
    applyUpdatedWallet: ReturnType<typeof vi.fn>;
  };
  let toast: { show: ReturnType<typeof vi.fn> };

  function answerDialog(confirmed: boolean): void {
    dialog.open.mockReturnValue({ afterClosed: () => of(confirmed) });
  }

  beforeEach(() => {
    dialog = { open: vi.fn() };
    walletService = { advancePhase: vi.fn(), loadWallets: vi.fn(), applyUpdatedWallet: vi.fn() };
    toast = { show: vi.fn() };

    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialog, useValue: dialog },
        { provide: WalletService, useValue: walletService },
        { provide: ToastService, useValue: toast },
      ],
    });
    service = TestBed.inject(WalletPhaseActionsService);
  });

  it.each([
    ['OPEN', openWallet],
    ['PREVIEW', previewWallet],
    ['COMPLETED', completedWallet],
  ])('is a no-op for a %s wallet', (_phase, wallet) => {
    service.requestAdvance(wallet);

    expect(dialog.open).not.toHaveBeenCalled();
    expect(walletService.advancePhase).not.toHaveBeenCalled();
  });

  it('does not PATCH when the dialog is cancelled', () => {
    answerDialog(false);

    service.requestAdvance(closedWallet);

    expect(dialog.open).toHaveBeenCalledTimes(1);
    expect(walletService.advancePhase).not.toHaveBeenCalled();
    expect(walletService.applyUpdatedWallet).not.toHaveBeenCalled();
  });

  it('moves a CLOSED wallet to review, applies the PATCH response and toasts on confirm', () => {
    answerDialog(true);
    walletService.advancePhase.mockReturnValue(of(reviewWallet));

    service.requestAdvance(closedWallet);

    expect(walletService.advancePhase).toHaveBeenCalledWith(closedWallet.id, {
      target: 'REVIEW',
      request: { state: 'REVIEW' },
    });
    expect(walletService.applyUpdatedWallet).toHaveBeenCalledWith(reviewWallet);
    expect(walletService.loadWallets).not.toHaveBeenCalled();
    expect(toast.show).toHaveBeenCalledWith('Wallet moved to review.');
  });

  it('completes a REVIEW wallet on confirm', () => {
    answerDialog(true);
    walletService.advancePhase.mockReturnValue(of(completedWallet));

    service.requestAdvance(reviewWallet);

    expect(walletService.advancePhase).toHaveBeenCalledWith(reviewWallet.id, {
      target: 'COMPLETED',
      request: { state: 'COMPLETED' },
    });
    expect(toast.show).toHaveBeenCalledWith('Wallet completed.');
  });

  it('uses the confirm dialog copy of the target transition', () => {
    answerDialog(false);

    service.requestAdvance(reviewWallet);

    const config = dialog.open.mock.calls[0][1];
    expect(config.width).toBe('28rem');
    expect(config.data.confirmLabel).toBe('Complete wallet');
    expect(config.data.walletName).toBe('Abril 2026');
  });

  it('toasts the backend problem detail when the PATCH is rejected', () => {
    answerDialog(true);
    walletService.advancePhase.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 422,
            error: { title: 'Unprocessable', detail: 'a closed wallet cannot be reopened' },
          }),
      ),
    );

    service.requestAdvance(closedWallet);

    expect(toast.show).toHaveBeenCalledWith('a closed wallet cannot be reopened');
    expect(walletService.applyUpdatedWallet).not.toHaveBeenCalled();
  });

  it('toasts the generic message when the error carries no problem detail', () => {
    answerDialog(true);
    walletService.advancePhase.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 500, error: 'boom' })),
    );

    service.requestAdvance(reviewWallet);

    expect(toast.show).toHaveBeenCalledWith('Could not complete the wallet.');
  });

  it('opens only one dialog for two rapid requests on the same wallet', () => {
    dialog.open.mockReturnValue({ afterClosed: () => new Subject<boolean>() });

    service.requestAdvance(closedWallet);
    service.requestAdvance(closedWallet);

    expect(dialog.open).toHaveBeenCalledTimes(1);
  });

  it('allows a new request after the dialog is closed without confirming', () => {
    answerDialog(false);

    service.requestAdvance(closedWallet);
    service.requestAdvance(closedWallet);

    expect(dialog.open).toHaveBeenCalledTimes(2);
  });

  it('ignores a request while the PATCH is in flight and allows one after it settles', () => {
    const pending = new Subject<Wallet>();
    answerDialog(true);
    walletService.advancePhase.mockReturnValue(pending);

    service.requestAdvance(closedWallet);
    service.requestAdvance(closedWallet);

    expect(dialog.open).toHaveBeenCalledTimes(1);

    pending.next(reviewWallet);
    pending.complete();
    service.requestAdvance(closedWallet);

    expect(dialog.open).toHaveBeenCalledTimes(2);
  });

  it('allows a new request after the PATCH fails', () => {
    answerDialog(true);
    walletService.advancePhase.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 422 })));

    service.requestAdvance(closedWallet);
    service.requestAdvance(closedWallet);

    expect(dialog.open).toHaveBeenCalledTimes(2);
  });
});
