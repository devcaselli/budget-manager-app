import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

import { BrlCurrencyPipe } from '@shared/pipes/brl-currency.pipe';
import { BrDatePipe } from '@shared/pipes/br-date.pipe';

import { PendingReview } from '../../models/pending-review';

/** Dumb checklist for the redesigned "Review imports" dialog (2026-09-17 screenshots) —
 * checkbox + name/date·bank/amount per row, no inline editing. Confirm/Cancel live in the
 * dialog's own footer (per the design), not here — the dialog reads `selectedIds()` via
 * `viewChild` when the user clicks its "Confirm selected" button. Rich editing (rename,
 * installment toggle, discard) stays exclusive to `PendingReviewListComponent` on the
 * dedicated `/review-imports` route. */
@Component({
  selector: 'app-pending-review-checklist',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrlCurrencyPipe, BrDatePipe],
  templateUrl: './pending-review-checklist.component.html',
  styleUrl: './pending-review-checklist.component.scss',
})
export class PendingReviewChecklistComponent {
  /** Not `input.required` — `PendingReviewDialogComponent` reads this component's
   * `selectedIds()` via `viewChild()` from its own `hasSelection` computed, which Angular
   * can evaluate before this input's first binding flush, and a required input throws
   * (NG0950) if read before being set. An empty-array default is a safe, valid transient
   * state (renders the `@empty` block) until the real items arrive. */
  readonly items = input<readonly PendingReview[]>([]);

  /** Opt-out selection — items are checked by default, matching `PendingReviewListComponent`'s
   * pattern (`pending-review-list.component.ts:60`). */
  protected readonly deselectedIds = signal<ReadonlySet<string>>(new Set());

  readonly selectedIds = computed(() =>
    this.items()
      .map((item) => item.id)
      .filter((id) => this.isSelected(id)),
  );

  protected isSelected(id: string): boolean {
    return !this.deselectedIds().has(id);
  }

  protected toggleSelected(id: string): void {
    const next = new Set(this.deselectedIds());
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    this.deselectedIds.set(next);
  }

  /** `purchaseAt` is a full ISO-8601 timestamp (e.g. `2026-07-20T10:00:00Z`) — `BrDatePipe`
   * expects a bare `YYYY-MM-DD` date, so slice before piping (same pattern used for date
   * inputs elsewhere, e.g. `expense-page.ts`'s `new Date().toISOString().slice(0, 10)`). */
  protected purchaseDate(item: PendingReview): string {
    return item.purchaseAt.slice(0, 10);
  }
}
