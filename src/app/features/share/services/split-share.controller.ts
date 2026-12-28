import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { Subject, catchError, merge, of, switchMap } from 'rxjs';

import { Payer } from '@features/payer/models/payer';
import { WalletService } from '@features/wallet/services/wallet.service';
import { DESKTOP_DIALOG_MAX_WIDTH, DESKTOP_DIALOG_WIDTH } from '@shared/constants/dialog.constants';
import { ToastService } from '@shared/services/toast.service';

import {
  InteractiveShareDialogComponent,
  InteractiveShareDialogData,
  InteractiveShareDialogResult,
} from '../components/interactive-share-dialog/interactive-share-dialog.component';
import { Share, ShareSourceType } from '../models/share';
import { ShareSplitSource } from '../models/share-split-source';
import { ShareService } from './share.service';

/**
 * Page-scoped state behind a row-level "Split" button: provide it in the component that
 * renders the rows. It loads the owner's shares and the wallet's payers on creation.
 */
@Injectable()
export class SplitShareController {
  private readonly shareService = inject(ShareService);
  private readonly walletService = inject(WalletService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  private readonly wallet = toSignal(this.walletService.selectedWallet$, { initialValue: null });
  private readonly walletId = computed(() => this.wallet()?.id ?? null);
  private readonly latestShares = toSignal(this.shareService.shares$, { initialValue: [] });
  private readonly error = toSignal(this.shareService.error$, { initialValue: null });
  private readonly hasFullList = signal(false);
  private readonly payerReload$ = new Subject<void>();
  private readonly payers = signal<readonly Payer[]>([]);

  /** `null` until a `loadAll()` succeeds: anything before that may be partial or stale. */
  readonly shares = computed<readonly Share[] | null>(() =>
    this.hasFullList() ? this.latestShares() : null,
  );
  readonly unavailable = computed(() => this.shares() === null && this.error() !== null);

  /** The API allows one ACTIVE share per source, stopped ones included. */
  private readonly takenSources = computed<ReadonlySet<string> | null>(() => {
    const shares = this.shares();
    if (!shares) return null;
    return new Set(
      shares
        .filter((share) => share.status === 'ACTIVE')
        .map((share) => `${share.sourceType}:${share.sourceId}`),
    );
  });

  constructor() {
    this.shareService.loaded$
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.hasFullList.set(true));
    this.shareService.loadAll();

    merge(toObservable(this.walletId), this.payerReload$.pipe(switchMap(() => of(this.walletId()))))
      .pipe(
        switchMap((walletId) =>
          walletId
            ? this.walletService.findPayersByWalletId(walletId).pipe(catchError(() => of([])))
            : of([]),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((payers) => this.payers.set(payers));
  }

  /** Reads signals, so a `computed()` calling it stays up to date. */
  canSplit(sourceType: ShareSourceType, sourceId: string): boolean {
    const taken = this.takenSources();
    return this.walletId() !== null && taken !== null && !taken.has(`${sourceType}:${sourceId}`);
  }

  open(source: ShareSplitSource, onCreated: () => void = () => undefined): void {
    const walletId = this.walletId();
    if (!walletId || !this.canSplit(source.sourceType, source.id)) return;

    const ref = this.dialog.open<
      InteractiveShareDialogComponent,
      InteractiveShareDialogData,
      InteractiveShareDialogResult
    >(InteractiveShareDialogComponent, {
      width: DESKTOP_DIALOG_WIDTH,
      maxWidth: DESKTOP_DIALOG_MAX_WIDTH,
      data: { walletId, source, payers: this.payers() },
    });
    const dialog = ref.componentInstance;

    ref
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (!result && !dialog.createdShare()) return;
        this.hasFullList.set(false);
        this.shareService.loadAll();
        this.payerReload$.next();
        onCreated();
        this.toast.show('Split created');
      });
  }
}
