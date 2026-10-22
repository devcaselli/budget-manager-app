import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { take } from 'rxjs';
import { Router } from '@angular/router';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { ToastService } from '@shared/services/toast.service';

import { PendingReviewChecklistComponent } from '../pending-review-checklist/pending-review-checklist.component';
import { PendingReviewService } from '../../services/pending-review.service';

/**
 * Smart `MatDialog` container for the redesigned "Review imports" modal (2026-09-17
 * screenshots) — resolves state via `PendingReviewService` directly (no more hosting
 * `PendingReviewPage` verbatim) and renders the simplified `PendingReviewChecklistComponent`.
 * Confirm/Cancel live in this dialog's own footer (matching the design), reading the
 * checklist's current selection via `viewChild` rather than the checklist owning its own
 * footer. Rich editing (rename, installment toggle, discard) is intentionally not offered
 * here — "Edit in full view" closes the dialog and routes to the dedicated
 * `/review-imports` page for that. No CDK drag&drop: not part of the design.
 */
@Component({
  selector: 'app-pending-review-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule, PendingReviewChecklistComponent],
  templateUrl: './pending-review-dialog.component.html',
  styleUrl: './pending-review-dialog.component.scss',
})
export class PendingReviewDialogComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly pendingReviewService = inject(PendingReviewService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  protected readonly dialogRef = inject(MatDialogRef<PendingReviewDialogComponent>);

  private readonly checklist = viewChild(PendingReviewChecklistComponent);

  protected readonly items = toSignal(this.pendingReviewService.pendingReviews$, { initialValue: [] });
  protected readonly isLoading = toSignal(this.pendingReviewService.loading$, { initialValue: false });
  protected readonly isConfirming = toSignal(this.pendingReviewService.confirming$, { initialValue: false });
  protected readonly errorMessage = toSignal(this.pendingReviewService.error$, { initialValue: null });
  protected readonly lastSyncReport = toSignal(this.pendingReviewService.lastSyncReport$, {
    initialValue: null,
  });

  protected readonly hasSelection = computed(() => (this.checklist()?.selectedIds().length ?? 0) > 0);

  constructor() {
    // Same "only fetch if empty" guard as `PendingReviewPage` — avoids a redundant GET
    // right after a sync run already populated the service via `applySyncResult`.
    this.pendingReviewService.pendingReviews$.pipe(take(1)).subscribe((items) => {
      if (items.length === 0) {
        this.pendingReviewService.loadAll();
      }
    });
  }

  protected onConfirmSelected(): void {
    const ids = this.checklist()?.selectedIds() ?? [];
    if (ids.length === 0) {
      return;
    }

    this.pendingReviewService
      .confirm(ids)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          if (result.confirmed.length > 0) {
            this.toast.show('Pending items confirmed');
          }
          if (result.failed.length === 0) {
            this.dialogRef.close();
          }
        },
        error: () => undefined,
      });
  }

  protected onEditInFullView(): void {
    this.dialogRef.close();
    this.router.navigate(['/review-imports']);
  }
}
