import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import {
  ExpenseViewerResponseDto,
  InstallmentViewerResponseDto,
  ReservedBudgetMigrationViewerResponseDto,
  SubscriptionViewerResponseDto,
} from './models/omega-viewer-dto';
import {
  OmegaViewerExpenseDetail,
  OmegaViewerInstallmentDetail,
  OmegaViewerReservedBudgetMigrationDetail,
  OmegaViewerSubscriptionDetail,
} from './models/omega-viewer-detail';
import { OmegaViewerService } from './omega-viewer.service';

function buildExpenseDto(overrides: Partial<ExpenseViewerResponseDto> = {}): ExpenseViewerResponseDto {
  return {
    id: 'expense-1',
    name: 'Groceries',
    cost: 100,
    remaining: 40,
    purchaseDate: '2026-07-01',
    walletId: 'wallet-1',
    creditCardId: 'card-1',
    flag: 'NONE',
    hidden: false,
    details: null,
    createdAt: '2026-07-01T10:00:00Z',
    updatedAt: '2026-07-02T10:00:00Z',
    tags: [{ id: 'tag-1', name: 'Market' }],
    paymentTrace: [],
    refs: [],
    ...overrides,
  };
}

function buildInstallmentDto(
  overrides: Partial<InstallmentViewerResponseDto> = {},
): InstallmentViewerResponseDto {
  return {
    id: 'installment-1',
    description: 'Laptop',
    details: 'Note',
    originalValue: 3000,
    installmentValue: 250,
    currency: 'BRL',
    installmentNumber: 12,
    purchaseDate: '2026-01-01',
    lastInstallmentDate: '2026-12-01',
    creditCardId: 'card-1',
    sourceEffectiveMonth: '2026-01',
    deleted: false,
    deletedAt: null,
    flag: 'NONE',
    createdAt: '2026-01-01T10:00:00Z',
    updatedAt: '2026-02-01T10:00:00Z',
    progress: { paidInstallments: 7, remainingInstallments: 5, totalInstallments: 12 },
    paymentTrace: [],
    refs: [],
    ...overrides,
  };
}

function buildSubscriptionDto(
  overrides: Partial<SubscriptionViewerResponseDto> = {},
): SubscriptionViewerResponseDto {
  return {
    id: 'subscription-1',
    description: 'Netflix',
    currency: 'BRL',
    startMonth: '2026-01',
    endMonth: null,
    state: 'PRODUCTION',
    creditCardId: 'card-1',
    flag: 'NONE',
    details: null,
    createdAt: '2026-01-01T10:00:00Z',
    updatedAt: '2026-01-15T10:00:00Z',
    versions: [],
    ...overrides,
  };
}

function buildReservedBudgetMigrationDto(
  overrides: Partial<ReservedBudgetMigrationViewerResponseDto> = {},
): ReservedBudgetMigrationViewerResponseDto {
  return {
    extraBudgetId: 'eb-1',
    description: 'Vacation money',
    amount: 500,
    currency: 'BRL',
    effectiveMonth: '2026-08',
    walletId: 'wallet-1',
    bulletId: 'bullet-1',
    bulletDescription: 'Groceries',
    reverted: false,
    revertedAt: null,
    reservedBudgetId: 'rb-1',
    reservedBudgetDescription: 'Vacation fund',
    reservedBudgetAmount: 2000,
    reservedBudgetRemaining: 1500,
    reservedBudgetActive: true,
    refs: [],
    ...overrides,
  };
}

describe('OmegaViewerService', () => {
  let service: OmegaViewerService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [OmegaViewerService, provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(OmegaViewerService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify({ ignoreCancelled: true });
  });

  describe('INSTALLMENT referenceMonth', () => {
    function loadProgress(referenceMonth?: string) {
      let result: OmegaViewerInstallmentDetail | undefined;
      service
        .load({ kind: 'INSTALLMENT', id: 'installment-1' }, referenceMonth)
        .subscribe((detail) => (result = detail as OmegaViewerInstallmentDetail));

      const req = httpMock.expectOne((r) => r.url.endsWith('/viewer/installments/installment-1'));
      expect(req.request.params.keys()).toEqual([]);
      req.flush(buildInstallmentDto());
      return result?.progress;
    }

    // The DTO starts 2026-01 with 12 charges; its own progress says 7/5.
    it.each([
      { month: '2025-12', previous: 0, remaining: 12 },
      { month: '2026-01', previous: 0, remaining: 12 },
      { month: '2026-11', previous: 10, remaining: 2 },
      { month: '2026-12', previous: 11, remaining: 1 },
      { month: '2027-01', previous: 12, remaining: 0 },
    ])('derives progress for $month without a query param', ({ month, previous, remaining }) => {
      expect(loadProgress(month)).toEqual({
        paidInstallments: previous,
        remainingInstallments: remaining,
        totalInstallments: 12,
      });
    });

    it.each([undefined, ''])('keeps the backend progress when the month is %j', (referenceMonth) => {
      expect(loadProgress(referenceMonth)).toEqual({
        paidInstallments: 7,
        remainingInstallments: 5,
        totalInstallments: 12,
      });
    });
  });

  describe('EXPENSE', () => {
    it('calls GET /viewer/expenses/{id} and maps the response to OmegaViewerExpenseDetail', () => {
      let result: OmegaViewerExpenseDetail | undefined;
      service.load({ kind: 'EXPENSE', id: 'expense-1' }).subscribe((detail) => {
        result = detail as OmegaViewerExpenseDetail;
      });

      httpMock.expectOne('/api/viewer/expenses/expense-1').flush(buildExpenseDto());

      expect(result?.kind).toBe('EXPENSE');
      expect(result?.name).toBe('Groceries');
      expect(result?.cost).toBe(100);
      expect(result?.remaining).toBe(40);
      expect(result?.details).toBeNull();
      expect(result?.tagIds).toEqual(['tag-1']);
      // BrDatePipe (the template consumer) expects a bare LocalDate string and appends its
      // own time component — the service truncates the DTO's full Instant to date-only.
      expect(result?.audit).toEqual({
        createdAt: '2026-07-01',
        updatedAt: '2026-07-02',
        deletedAt: null,
      });
    });

    it('never calls the old fallback endpoint /expenses/{id}', () => {
      service.load({ kind: 'EXPENSE', id: 'expense-1' }).subscribe();

      httpMock.expectOne('/api/viewer/expenses/expense-1').flush(buildExpenseDto());
      httpMock.expectNone('/api/expenses/expense-1');
    });

    it('maps refs with the backend-resolved label directly, without a second HTTP call', () => {
      let result: OmegaViewerExpenseDetail | undefined;
      service.load({ kind: 'EXPENSE', id: 'expense-1' }).subscribe((detail) => {
        result = detail as OmegaViewerExpenseDetail;
      });

      httpMock.expectOne('/api/viewer/expenses/expense-1').flush(
        buildExpenseDto({
          refs: [{ type: 'INSTALLMENT', id: 'installment-1', label: 'Parcelamento' }],
        }),
      );
      httpMock.verify();

      expect(result?.links).toEqual([
        { ref: { kind: 'INSTALLMENT', id: 'installment-1' }, label: 'Parcelamento' },
      ]);
    });

    it('always reports installmentsRemaining as null (the Expense DTO carries no progress field)', () => {
      let result: OmegaViewerExpenseDetail | undefined;
      service.load({ kind: 'EXPENSE', id: 'expense-1' }).subscribe((detail) => {
        result = detail as OmegaViewerExpenseDetail;
      });

      httpMock
        .expectOne('/api/viewer/expenses/expense-1')
        .flush(buildExpenseDto({ refs: [{ type: 'INSTALLMENT', id: 'installment-1', label: 'Parcelamento' }] }));

      expect(result?.installmentsRemaining).toBeNull();
    });

    it('always reports payerName as null (the DTO exposes payerIds per payment line, not a resolved name)', () => {
      let result: OmegaViewerExpenseDetail | undefined;
      service.load({ kind: 'EXPENSE', id: 'expense-1' }).subscribe((detail) => {
        result = detail as OmegaViewerExpenseDetail;
      });

      httpMock.expectOne('/api/viewer/expenses/expense-1').flush(buildExpenseDto());

      expect(result?.payerName).toBeNull();
    });

    it('maps paymentTrace lines to OmegaViewerPayment, preserving payerIds per line', () => {
      let result: OmegaViewerExpenseDetail | undefined;
      service.load({ kind: 'EXPENSE', id: 'expense-1' }).subscribe((detail) => {
        result = detail as OmegaViewerExpenseDetail;
      });

      httpMock.expectOne('/api/viewer/expenses/expense-1').flush(
        buildExpenseDto({
          paymentTrace: [
            {
              id: 'payment-1',
              amount: 40,
              paymentDate: '2026-07-05T12:00:00Z',
              bulletId: 'bullet-1',
              bulletDescription: 'Salary bullet',
              reversal: false,
              reversed: false,
              reversedPaymentId: null,
              payerIds: ['user-1', 'user-2'],
              kind: 'NORMAL',
            },
          ],
        }),
      );

      expect(result?.payments).toEqual([
        {
          id: 'payment-1',
          amount: 40,
          paymentDate: '2026-07-05T12:00:00Z',
          bulletId: 'bullet-1',
          bulletDescription: 'Salary bullet',
          reversal: false,
          reversed: false,
          reversedPaymentId: null,
          payerIds: ['user-1', 'user-2'],
          kind: 'NORMAL',
        },
      ]);
    });

    it('maps kind SHARED through unchanged, so a share-quota payment is identifiable client-side', () => {
      let result: OmegaViewerExpenseDetail | undefined;
      service.load({ kind: 'EXPENSE', id: 'expense-1' }).subscribe((detail) => {
        result = detail as OmegaViewerExpenseDetail;
      });

      httpMock.expectOne('/api/viewer/expenses/expense-1').flush(
        buildExpenseDto({
          paymentTrace: [
            {
              id: 'payment-2',
              amount: 20,
              paymentDate: '2026-07-05T12:00:00Z',
              bulletId: 'bullet-1',
              bulletDescription: 'Salary bullet',
              reversal: false,
              reversed: false,
              reversedPaymentId: null,
              payerIds: ['user-1'],
              kind: 'SHARED',
            },
          ],
        }),
      );

      expect(result?.payments[0]?.kind).toBe('SHARED');
    });
  });

  describe('INSTALLMENT', () => {
    it('calls GET /viewer/installments/{id} and maps the response to OmegaViewerInstallmentDetail', () => {
      let result: OmegaViewerInstallmentDetail | undefined;
      service.load({ kind: 'INSTALLMENT', id: 'installment-1' }).subscribe((detail) => {
        result = detail as OmegaViewerInstallmentDetail;
      });

      httpMock.expectOne('/api/viewer/installments/installment-1').flush(buildInstallmentDto());

      expect(result?.kind).toBe('INSTALLMENT');
      expect(result?.description).toBe('Laptop');
      expect(result?.details).toBe('Note');
      expect(result?.audit).toEqual({
        createdAt: '2026-01-01',
        updatedAt: '2026-02-01',
        deletedAt: null,
      });
    });

    it('never calls the old fallback endpoint /installments/{id}', () => {
      service.load({ kind: 'INSTALLMENT', id: 'installment-1' }).subscribe();

      httpMock.expectOne('/api/viewer/installments/installment-1').flush(buildInstallmentDto());
      httpMock.expectNone('/api/installments/installment-1');
    });

    it('maps the real InstallmentProgressDto counts, replacing the old installmentNumber placeholder', () => {
      let result: OmegaViewerInstallmentDetail | undefined;
      service.load({ kind: 'INSTALLMENT', id: 'installment-1' }).subscribe((detail) => {
        result = detail as OmegaViewerInstallmentDetail;
      });

      httpMock.expectOne('/api/viewer/installments/installment-1').flush(
        buildInstallmentDto({
          progress: { paidInstallments: 0, remainingInstallments: 12, totalInstallments: 12 },
        }),
      );

      expect(result?.progress).toEqual({
        paidInstallments: 0,
        remainingInstallments: 12,
        totalInstallments: 12,
      });
    });

    it('maps a deletedAt timestamp onto audit when the installment is soft-deleted', () => {
      let result: OmegaViewerInstallmentDetail | undefined;
      service.load({ kind: 'INSTALLMENT', id: 'installment-1' }).subscribe((detail) => {
        result = detail as OmegaViewerInstallmentDetail;
      });

      httpMock
        .expectOne('/api/viewer/installments/installment-1')
        .flush(buildInstallmentDto({ deleted: true, deletedAt: '2026-03-01T09:00:00Z' }));

      expect(result?.audit?.deletedAt).toBe('2026-03-01');
    });

    it('maps refs with the backend-resolved label directly', () => {
      let result: OmegaViewerInstallmentDetail | undefined;
      service.load({ kind: 'INSTALLMENT', id: 'installment-1' }).subscribe((detail) => {
        result = detail as OmegaViewerInstallmentDetail;
      });

      httpMock.expectOne('/api/viewer/installments/installment-1').flush(
        buildInstallmentDto({
          refs: [{ type: 'EXPENSE', id: 'expense-9', label: 'Laptop' }],
        }),
      );

      expect(result?.links).toEqual([{ ref: { kind: 'EXPENSE', id: 'expense-9' }, label: 'Laptop' }]);
    });

    it('maps paymentTrace lines to OmegaViewerPayment, same as EXPENSE (F-09)', () => {
      let result: OmegaViewerInstallmentDetail | undefined;
      service.load({ kind: 'INSTALLMENT', id: 'installment-1' }).subscribe((detail) => {
        result = detail as OmegaViewerInstallmentDetail;
      });

      httpMock.expectOne('/api/viewer/installments/installment-1').flush(
        buildInstallmentDto({
          paymentTrace: [
            {
              id: 'payment-1',
              amount: 250,
              paymentDate: '2026-07-05T12:00:00Z',
              bulletId: 'bullet-1',
              bulletDescription: 'Card bullet',
              reversal: false,
              reversed: false,
              reversedPaymentId: null,
              payerIds: ['user-1'],
              kind: 'NORMAL',
            },
          ],
        }),
      );

      expect(result?.payments).toEqual([
        {
          id: 'payment-1',
          amount: 250,
          paymentDate: '2026-07-05T12:00:00Z',
          bulletId: 'bullet-1',
          bulletDescription: 'Card bullet',
          reversal: false,
          reversed: false,
          reversedPaymentId: null,
          payerIds: ['user-1'],
          kind: 'NORMAL',
        },
      ]);
    });
  });

  describe('SUBSCRIPTION', () => {
    it('calls GET /viewer/subscriptions/{id} and maps the response to OmegaViewerSubscriptionDetail', () => {
      let result: OmegaViewerSubscriptionDetail | undefined;
      service.load({ kind: 'SUBSCRIPTION', id: 'subscription-1' }).subscribe((detail) => {
        result = detail as OmegaViewerSubscriptionDetail;
      });

      httpMock.expectOne('/api/viewer/subscriptions/subscription-1').flush(buildSubscriptionDto());

      expect(result?.kind).toBe('SUBSCRIPTION');
      expect(result?.description).toBe('Netflix');
      expect(result?.payerName).toBeNull();
      expect(result?.links).toEqual([]);
      expect(result?.audit).toEqual({
        createdAt: '2026-01-01',
        updatedAt: '2026-01-15',
        deletedAt: null,
      });
    });

    it('never calls the old fallback endpoint /subscriptions/{id}', () => {
      service.load({ kind: 'SUBSCRIPTION', id: 'subscription-1' }).subscribe();

      httpMock.expectOne('/api/viewer/subscriptions/subscription-1').flush(buildSubscriptionDto());
      httpMock.expectNone('/api/subscriptions/subscription-1');
    });

    it('maps state PREVIEW/PRODUCTION from the raw string state field', () => {
      let result: OmegaViewerSubscriptionDetail | undefined;
      service.load({ kind: 'SUBSCRIPTION', id: 'subscription-1' }).subscribe((detail) => {
        result = detail as OmegaViewerSubscriptionDetail;
      });

      httpMock
        .expectOne('/api/viewer/subscriptions/subscription-1')
        .flush(buildSubscriptionDto({ state: 'PREVIEW' }));

      expect(result?.state).toBe('PREVIEW');
    });
  });

  // RBM-F14/F17 — GET path confirmed against the real backend (RBM-F1 gate). extraBudgetId is
  // the id, not a separate migration id (there isn't one).
  describe('RESERVED_BUDGET_MIGRATION', () => {
    it('calls GET /viewer/reserved-budget-migrations/{extraBudgetId} and maps the response 1:1', () => {
      let result: OmegaViewerReservedBudgetMigrationDetail | undefined;
      service.load({ kind: 'RESERVED_BUDGET_MIGRATION', id: 'eb-1' }).subscribe((detail) => {
        result = detail as OmegaViewerReservedBudgetMigrationDetail;
      });

      httpMock
        .expectOne('/api/viewer/reserved-budget-migrations/eb-1')
        .flush(buildReservedBudgetMigrationDto());

      expect(result?.kind).toBe('RESERVED_BUDGET_MIGRATION');
      expect(result?.extraBudgetId).toBe('eb-1');
      expect(result?.reservedBudgetId).toBe('rb-1');
      expect(result?.reservedBudgetDescription).toBe('Vacation fund');
      expect(result?.bulletId).toBe('bullet-1');
      expect(result?.bulletDescription).toBe('Groceries');
      expect(result?.amount).toBe(500);
      expect(result?.currency).toBe('BRL');
      expect(result?.effectiveMonth).toBe('2026-08');
      expect(result?.description).toBe('Vacation money');
      expect(result?.ref).toEqual({ kind: 'RESERVED_BUDGET_MIGRATION', id: 'eb-1' });
    });

    it('reports revertable as true and reverted as false for a live migration — post-epic review MAJOR 2', () => {
      let result: OmegaViewerReservedBudgetMigrationDetail | undefined;
      service.load({ kind: 'RESERVED_BUDGET_MIGRATION', id: 'eb-1' }).subscribe((detail) => {
        result = detail as OmegaViewerReservedBudgetMigrationDetail;
      });

      httpMock
        .expectOne('/api/viewer/reserved-budget-migrations/eb-1')
        .flush(buildReservedBudgetMigrationDto({ reverted: false }));

      expect(result?.revertable).toBe(true);
      expect(result?.reverted).toBe(false);
    });

    it('reports revertable as false once the DTO marks the migration reverted — post-epic review MAJOR 2', () => {
      let result: OmegaViewerReservedBudgetMigrationDetail | undefined;
      service.load({ kind: 'RESERVED_BUDGET_MIGRATION', id: 'eb-1' }).subscribe((detail) => {
        result = detail as OmegaViewerReservedBudgetMigrationDetail;
      });

      httpMock
        .expectOne('/api/viewer/reserved-budget-migrations/eb-1')
        .flush(buildReservedBudgetMigrationDto({ reverted: true, revertedAt: '2026-08-10T10:00:00Z' }));

      expect(result?.revertable).toBe(false);
      expect(result?.reverted).toBe(true);
    });

    it('maps refs into links, same as mapExpense/mapInstallment — post-epic review MAJOR 1', () => {
      let result: OmegaViewerReservedBudgetMigrationDetail | undefined;
      service.load({ kind: 'RESERVED_BUDGET_MIGRATION', id: 'eb-1' }).subscribe((detail) => {
        result = detail as OmegaViewerReservedBudgetMigrationDetail;
      });

      httpMock.expectOne('/api/viewer/reserved-budget-migrations/eb-1').flush(
        buildReservedBudgetMigrationDto({
          refs: [{ type: 'RESERVED_BUDGET_MIGRATION', id: 'eb-2', label: 'Outra migration' }],
        }),
      );

      expect(result?.links).toEqual([
        { ref: { kind: 'RESERVED_BUDGET_MIGRATION', id: 'eb-2' }, label: 'Outra migration' },
      ]);
    });

    it('has an empty links array when the DTO carries no refs', () => {
      let result: OmegaViewerReservedBudgetMigrationDetail | undefined;
      service.load({ kind: 'RESERVED_BUDGET_MIGRATION', id: 'eb-1' }).subscribe((detail) => {
        result = detail as OmegaViewerReservedBudgetMigrationDetail;
      });

      httpMock
        .expectOne('/api/viewer/reserved-budget-migrations/eb-1')
        .flush(buildReservedBudgetMigrationDto());

      expect(result?.links).toEqual([]);
    });

    it('has a null audit block (the real DTO carries no timestamps at all)', () => {
      let result: OmegaViewerReservedBudgetMigrationDetail | undefined;
      service.load({ kind: 'RESERVED_BUDGET_MIGRATION', id: 'eb-1' }).subscribe((detail) => {
        result = detail as OmegaViewerReservedBudgetMigrationDetail;
      });

      httpMock
        .expectOne('/api/viewer/reserved-budget-migrations/eb-1')
        .flush(buildReservedBudgetMigrationDto());

      expect(result?.audit).toBeNull();
    });
  });
});
