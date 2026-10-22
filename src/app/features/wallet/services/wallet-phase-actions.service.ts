import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { filter, finalize, switchMap, take } from 'rxjs';

import { ToastService } from '@shared/services/toast.service';

import {
  WalletConfirmDialogComponent,
  WalletConfirmDialogData,
} from '../components/wallet-confirm-dialog/wallet-confirm-dialog.component';
import { Wallet } from '../models/wallet';
import { nextWalletTransition, WalletTransition, walletPhaseOf } from '../models/wallet-phase';
import { WalletService } from './wallet.service';

type AdvanceTarget = WalletTransition['target'];

interface ProblemDetail {
  readonly detail: string;
}

const DIALOG_WIDTH = '28rem';
const DIALOG_MAX_WIDTH = 'calc(100vw - 2rem)';

const SUCCESS_MESSAGE: Readonly<Record<AdvanceTarget, string>> = {
  REVIEW: 'Wallet moved to review.',
  COMPLETED: 'Wallet completed.',
};

const FALLBACK_ERROR_MESSAGE: Readonly<Record<AdvanceTarget, string>> = {
  REVIEW: 'Could not move the wallet to review.',
  COMPLETED: 'Could not complete the wallet.',
};

const DIALOG_COPY: Readonly<
  Record<AdvanceTarget, Omit<WalletConfirmDialogData, 'walletName'>>
> = {
  REVIEW: {
    titlePrefix: 'Move to',
    titleEmphasis: 'review?',
    subtitle: 'This action cannot be undone',
    messagePrefix: 'You are about to move the wallet',
    messageSuffix:
      'to review. Items and payments become editable again for reconciliation; budget and schedule stay locked. It can never return to closed or open.',
    confirmLabel: 'Move to review',
    confirmIcon: 'fact_check',
    tone: 'danger',
  },
  COMPLETED: {
    titlePrefix: 'Complete',
    titleEmphasis: 'wallet?',
    subtitle: 'This action cannot be undone',
    messagePrefix: 'You are about to complete the wallet',
    messageSuffix: 'now. It becomes permanently read-only.',
    confirmLabel: 'Complete wallet',
    confirmIcon: 'task_alt',
    tone: 'danger',
  },
};

function isProblemDetail(value: unknown): value is ProblemDetail {
  return (
    typeof value === 'object' &&
    value !== null &&
    'detail' in value &&
    typeof value.detail === 'string' &&
    value.detail.length > 0
  );
}

/**
 * Confirm + advance orchestration for the forward wallet phase transitions
 * (CLOSED → REVIEW, REVIEW → COMPLETED), shared by the wallet page and the shell banner.
 * Every stream here is one-shot (dialog close, single PATCH), so nothing outlives the call.
 * A wallet is marked in-flight from the moment its dialog opens until the stream ends.
 */
@Injectable({ providedIn: 'root' })
export class WalletPhaseActionsService {
  private readonly dialog = inject(MatDialog);
  private readonly walletService = inject(WalletService);
  private readonly toast = inject(ToastService);
  private readonly inFlightWalletIds = new Set<string>();

  requestAdvance(wallet: Wallet): void {
    const transition = nextWalletTransition(walletPhaseOf(wallet));
    if (!transition || this.inFlightWalletIds.has(wallet.id)) return;

    this.inFlightWalletIds.add(wallet.id);
    this.dialog
      .open<WalletConfirmDialogComponent, WalletConfirmDialogData, boolean>(
        WalletConfirmDialogComponent,
        {
          width: DIALOG_WIDTH,
          maxWidth: DIALOG_MAX_WIDTH,
          data: { ...DIALOG_COPY[transition.target], walletName: wallet.description || 'Unnamed' },
        },
      )
      .afterClosed()
      .pipe(
        take(1),
        filter((confirmed): confirmed is true => confirmed === true),
        switchMap(() => this.walletService.advancePhase(wallet.id, transition)),
        finalize(() => this.inFlightWalletIds.delete(wallet.id)),
      )
      .subscribe({
        next: (updated) => {
          this.walletService.applyUpdatedWallet(updated);
          this.toast.show(SUCCESS_MESSAGE[transition.target]);
        },
        error: (error: unknown) =>
          this.toast.show(this.errorMessage(error, transition.target)),
      });
  }

  private errorMessage(error: unknown, target: AdvanceTarget): string {
    if (error instanceof HttpErrorResponse && isProblemDetail(error.error)) {
      return error.error.detail;
    }
    return FALLBACK_ERROR_MESSAGE[target];
  }
}
