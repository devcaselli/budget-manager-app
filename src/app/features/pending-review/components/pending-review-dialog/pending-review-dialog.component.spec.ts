import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { ToastService } from '@shared/services/toast.service';

import { PendingReview } from '../../models/pending-review';
import { PendingReviewService } from '../../services/pending-review.service';
import { SyncReport } from '@features/sync/models/sync';
import { PendingReviewDialogComponent } from './pending-review-dialog.component';

function makeReview(overrides: Partial<PendingReview> = {}): PendingReview {
  return {
    id: 'pr-1',
    sourcePendingId: 'src-1',
    bank: 'Nubank',
    cardLast4: '1234',
    cardLabel: 'Nubank •1234',
    amount: 129.9,
    currency: 'BRL',
    merchant: 'Uber',
    purchaseAt: '2026-07-20T10:00:00Z',
    nameOverride: null,
    resolvedName: 'Uber',
    installmentNumber: null,
    status: 'PENDING_REVIEW',
    ...overrides,
  };
}

class FakePendingReviewService {
  readonly pendingReviews$ = new BehaviorSubject<readonly PendingReview[]>([]);
  readonly loading$ = new BehaviorSubject(false);
  readonly confirming$ = new BehaviorSubject(false);
  readonly error$ = new BehaviorSubject<string | null>(null);
  readonly lastSyncReport$ = new BehaviorSubject<SyncReport | null>(null);
  loadAll = vi.fn();
  confirm = vi.fn().mockReturnValue(of({ confirmed: [], failed: [] }));
}

describe('PendingReviewDialogComponent', () => {
  let fixture: ComponentFixture<PendingReviewDialogComponent>;
  let pendingReviewService: FakePendingReviewService;
  let dialogRef: { close: ReturnType<typeof vi.fn> };
  let router: { navigate: ReturnType<typeof vi.fn> };
  let toast: { show: ReturnType<typeof vi.fn> };

  function setUp(items: readonly PendingReview[] = [makeReview()]): void {
    pendingReviewService = new FakePendingReviewService();
    pendingReviewService.pendingReviews$.next(items);
    dialogRef = { close: vi.fn() };
    router = { navigate: vi.fn() };
    toast = { show: vi.fn() };

    TestBed.configureTestingModule({
      imports: [PendingReviewDialogComponent],
      providers: [
        { provide: PendingReviewService, useValue: pendingReviewService },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: Router, useValue: router },
        { provide: ToastService, useValue: toast },
      ],
    });

    fixture = TestBed.createComponent(PendingReviewDialogComponent);
    fixture.detectChanges();
  }

  it('does not call loadAll when items are already present', () => {
    setUp([makeReview()]);
    expect(pendingReviewService.loadAll).not.toHaveBeenCalled();
  });

  it('calls loadAll when the service starts out empty', () => {
    setUp([]);
    expect(pendingReviewService.loadAll).toHaveBeenCalled();
  });

  it('renders one checklist row per pending item', () => {
    setUp([makeReview({ id: 'a' }), makeReview({ id: 'b', resolvedName: 'iFood' })]);
    const rows = fixture.nativeElement.querySelectorAll('.prc-row');
    expect(rows.length).toBe(2);
  });

  it('renders the skip-count note from the last sync report', () => {
    setUp([makeReview()]);
    pendingReviewService.lastSyncReport$.next({ created: 1, skipped: 3, fallback: 0, errors: 0 });
    fixture.detectChanges();

    const note = fixture.nativeElement.querySelector('.prd__skip-note');
    expect(note?.textContent).toContain('3');
  });

  it('disables Confirm selected when nothing is selected', () => {
    setUp([makeReview()]);
    const checkbox: HTMLInputElement = fixture.nativeElement.querySelector('.prc-check');
    checkbox.click();
    fixture.detectChanges();

    const confirmBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.ew-btn--primary');
    expect(confirmBtn.disabled).toBe(true);
  });

  it('confirms the selected ids and closes the dialog when nothing fails', () => {
    setUp([makeReview({ id: 'pr-1' }), makeReview({ id: 'pr-2' })]);
    pendingReviewService.confirm.mockReturnValue(
      of({ confirmed: [{ pendingExpenseReviewId: 'pr-1', expenseId: 'e-1' }], failed: [] }),
    );

    const confirmBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.ew-btn--primary');
    confirmBtn.click();
    fixture.detectChanges();

    expect(pendingReviewService.confirm).toHaveBeenCalledWith(['pr-1', 'pr-2']);
    expect(toast.show).toHaveBeenCalled();
    expect(dialogRef.close).toHaveBeenCalled();
  });

  it('keeps the dialog open when confirm reports a partial failure', () => {
    setUp([makeReview({ id: 'pr-1' })]);
    pendingReviewService.confirm.mockReturnValue(
      of({ confirmed: [], failed: [{ pendingExpenseReviewId: 'pr-1', errorMessage: 'boom' }] }),
    );

    const confirmBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.ew-btn--primary');
    confirmBtn.click();
    fixture.detectChanges();

    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('does not close the dialog when confirm errors', () => {
    setUp([makeReview({ id: 'pr-1' })]);
    pendingReviewService.confirm.mockReturnValue(throwError(() => new Error('network')));

    const confirmBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.ew-btn--primary');
    confirmBtn.click();
    fixture.detectChanges();

    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('closes the dialog and navigates to /review-imports on "Edit in full view"', () => {
    setUp([makeReview()]);
    const editLink: HTMLButtonElement = fixture.nativeElement.querySelector('.prd__edit-link');
    editLink.click();

    expect(dialogRef.close).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/review-imports']);
  });

  it('shows a loading state instead of the checklist while loading', () => {
    setUp([makeReview()]);
    pendingReviewService.loading$.next(true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.prc-row')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Loading pending imports');
  });

  it('shows an error message instead of the checklist on error', () => {
    setUp([makeReview()]);
    pendingReviewService.error$.next('Something broke');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.prc-row')).toBeNull();
    expect(fixture.nativeElement.querySelector('.ew-alert')?.textContent).toContain('Something broke');
  });
});
