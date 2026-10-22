import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PendingReview } from '../../models/pending-review';
import { PendingReviewChecklistComponent } from './pending-review-checklist.component';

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

describe('PendingReviewChecklistComponent', () => {
  let fixture: ComponentFixture<PendingReviewChecklistComponent>;

  function setUp(items: readonly PendingReview[]): void {
    TestBed.configureTestingModule({
      imports: [PendingReviewChecklistComponent],
    });

    fixture = TestBed.createComponent(PendingReviewChecklistComponent);
    fixture.componentRef.setInput('items', items);
    fixture.detectChanges();
  }

  it('renders one row per item, all selected by default', () => {
    setUp([makeReview({ id: 'a' }), makeReview({ id: 'b' })]);

    const rows = fixture.nativeElement.querySelectorAll('.prc-row');
    expect(rows.length).toBe(2);

    const checkboxes: NodeListOf<HTMLInputElement> = fixture.nativeElement.querySelectorAll('.prc-check');
    checkboxes.forEach((cb) => expect(cb.checked).toBe(true));

    expect(fixture.componentInstance.selectedIds()).toEqual(['a', 'b']);
  });

  it('renders an empty state with no items', () => {
    setUp([]);

    expect(fixture.nativeElement.querySelector('.prc-row')).toBeNull();
    expect(fixture.nativeElement.querySelector('.ew-empty')?.textContent).toContain('No pending imports');
  });

  it('unchecking a row removes it from selectedIds', () => {
    setUp([makeReview({ id: 'a' }), makeReview({ id: 'b' })]);

    const checkbox: HTMLInputElement = fixture.nativeElement.querySelector('.prc-check');
    checkbox.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.selectedIds()).toEqual(['b']);
  });

  it('re-checking a previously unchecked row restores it to selectedIds', () => {
    setUp([makeReview({ id: 'a' })]);

    const checkbox: HTMLInputElement = fixture.nativeElement.querySelector('.prc-check');
    checkbox.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.selectedIds()).toEqual([]);

    checkbox.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.selectedIds()).toEqual(['a']);
  });

  it('renders name, date, bank and amount for each row', () => {
    setUp([makeReview({ resolvedName: 'iFood', bank: 'Itaú', amount: 45.5, purchaseAt: '2026-03-05T08:00:00Z' })]);

    const name = fixture.nativeElement.querySelector('.prc-name');
    const meta = fixture.nativeElement.querySelector('.prc-meta');
    const amount = fixture.nativeElement.querySelector('.prc-amount');

    expect(name.textContent).toContain('iFood');
    expect(meta.textContent).toContain('Itaú');
    expect(amount.textContent).toContain('45,50');
  });
});
