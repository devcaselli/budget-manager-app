import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * Dumb banner shown globally (hosted by `ShellComponent`, below the topbar) when the
 * signed-in wallet has bank-SMS imports waiting for review. Ported from the
 * Expenses-page-local `.ep-import-banner` (post-epic-audit P3-1) — moved here so it's
 * visible regardless of which page the user is on when a sync completes, matching the
 * redesign's "sync trigger + badge live in the topbar, globally" spec (2026-09-17
 * screenshots). Never injects a service itself: `ShellComponent` resolves the pending
 * count/report and owns dismissal state.
 */
@Component({
  selector: 'app-import-pending-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './import-pending-banner.component.html',
  styleUrl: './import-pending-banner.component.scss',
})
export class ImportPendingBannerComponent {
  readonly pendingCount = input.required<number>();
  /** `null` until a sync has run this session (see `PendingReviewService.lastSyncReport$`
   *  doc) — the second banner line only renders once both are non-null. */
  readonly skipped = input<number | null>(null);
  readonly errors = input<number | null>(null);

  readonly later = output<void>();
  readonly review = output<void>();
}
