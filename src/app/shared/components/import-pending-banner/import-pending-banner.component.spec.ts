import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ImportPendingBannerComponent } from './import-pending-banner.component';

describe('ImportPendingBannerComponent', () => {
  let fixture: ComponentFixture<ImportPendingBannerComponent>;

  function setUp(pendingCount: number, skipped: number | null = null, errors: number | null = null): void {
    TestBed.configureTestingModule({
      imports: [ImportPendingBannerComponent],
    });

    fixture = TestBed.createComponent(ImportPendingBannerComponent);
    fixture.componentRef.setInput('pendingCount', pendingCount);
    fixture.componentRef.setInput('skipped', skipped);
    fixture.componentRef.setInput('errors', errors);
    fixture.detectChanges();
  }

  it('renders the pending count in the title', () => {
    setUp(2);
    const title = fixture.nativeElement.querySelector('.ipb-banner-title');
    expect(title.textContent).toContain('2');
  });

  it('omits the skip/error subline when skipped or errors is null', () => {
    setUp(2);
    expect(fixture.nativeElement.querySelector('.ipb-banner-sub')).toBeNull();
  });

  it('renders the skip/error subline once both skipped and errors are non-null', () => {
    setUp(2, 22, 0);
    const sub = fixture.nativeElement.querySelector('.ipb-banner-sub');
    expect(sub?.textContent).toContain('22');
    expect(sub?.textContent).toContain('0');
  });

  it('emits later on the Later button click', () => {
    setUp(2);
    const spy = vi.fn();
    fixture.componentInstance.later.subscribe(spy);

    fixture.nativeElement.querySelector('.ipb-btn--ghost').click();

    expect(spy).toHaveBeenCalled();
  });

  it('emits review on the Review button click', () => {
    setUp(2);
    const spy = vi.fn();
    fixture.componentInstance.review.subscribe(spy);

    fixture.nativeElement.querySelector('.ipb-btn--solid').click();

    expect(spy).toHaveBeenCalled();
  });
});
